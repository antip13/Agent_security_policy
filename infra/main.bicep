@description('Environment name used to derive unique resource names, e.g. "stda-pilot".')
param environmentName string

@description('Azure region for all resources.')
param location string = resourceGroup().location

@description('Name of the Azure AI Foundry model deployment to reference for explanations (approved before build per docs/architecture.md §6). Leave empty to skip Foundry role assignment.')
param foundryProjectResourceId string = ''

var resourceToken = uniqueString(subscription().subscriptionId, resourceGroup().id, environmentName)
var storageAccountName = toLower('stda${take(resourceToken, 10)}')
var appInsightsName = '${environmentName}-appi'
var logAnalyticsName = '${environmentName}-law'
var readerFunctionAppName = '${environmentName}-reader'
var writerFunctionAppName = '${environmentName}-writer'
var readerIdentityName = '${environmentName}-reader-id'
var writerIdentityName = '${environmentName}-writer-id'
var planName = '${environmentName}-plan'

module monitoring 'modules/monitoring.bicep' = {
  name: 'monitoring'
  params: {
    location: location
    appInsightsName: appInsightsName
    logAnalyticsName: logAnalyticsName
  }
}

module storage 'modules/storage.bicep' = {
  name: 'storage'
  params: {
    location: location
    storageAccountName: storageAccountName
  }
}

module identities 'modules/identity.bicep' = {
  name: 'identities'
  params: {
    location: location
    readerIdentityName: readerIdentityName
    writerIdentityName: writerIdentityName
  }
}

resource storageAccountRef 'Microsoft.Storage/storageAccounts@2023-01-01' existing = {
  name: storageAccountName
  dependsOn: [
    storage
  ]
}

module functionApps 'modules/functionApps.bicep' = {
  name: 'functionApps'
  params: {
    location: location
    planName: planName
    readerFunctionAppName: readerFunctionAppName
    writerFunctionAppName: writerFunctionAppName
    readerIdentityResourceId: identities.outputs.readerIdentityResourceId
    readerIdentityClientId: identities.outputs.readerIdentityClientId
    writerIdentityResourceId: identities.outputs.writerIdentityResourceId
    writerIdentityClientId: identities.outputs.writerIdentityClientId
    storageAccountName: storage.outputs.storageAccountName
    appInsightsConnectionString: monitoring.outputs.appInsightsConnectionString
    // WEBSITE_CONTENTAZUREFILECONNECTIONSTRING requires an account-key connection string (the
    // Azure Files content-share mount does not yet support the managed-identity-only path on
    // Linux Consumption); scoped strictly to the platform-internal content share, not application data.
    contentStorageConnectionString: 'DefaultEndpointsProtocol=https;AccountName=${storage.outputs.storageAccountName};AccountKey=${storageAccountRef.listKeys().keys[0].value};EndpointSuffix=${environment().suffixes.storage}'
  }
}

module rbac 'modules/rbac.bicep' = {
  name: 'rbac'
  params: {
    storageAccountName: storage.outputs.storageAccountName
    readerIdentityPrincipalId: identities.outputs.readerIdentityPrincipalId
    writerIdentityPrincipalId: identities.outputs.writerIdentityPrincipalId
  }
}

output readerFunctionAppName string = functionApps.outputs.readerFunctionAppName
output writerFunctionAppName string = functionApps.outputs.writerFunctionAppName
output storageAccountName string = storage.outputs.storageAccountName
output readerIdentityClientId string = identities.outputs.readerIdentityClientId
output writerIdentityClientId string = identities.outputs.writerIdentityClientId

// NOTE: foundryProjectResourceId is intentionally unused in this MVP module set — Foundry model
// deployment, region, quota, and data-processing settings require separate approval before the
// reader app's Foundry call path (src/functions-reader/src/lib/foundryExplainer.ts) is wired up.
// See docs/architecture.md §6.
