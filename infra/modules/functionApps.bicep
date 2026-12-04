param location string
param planName string
param readerFunctionAppName string
param writerFunctionAppName string
param readerIdentityResourceId string
param readerIdentityClientId string
param writerIdentityResourceId string
param writerIdentityClientId string
param storageAccountName string
param appInsightsConnectionString string
@secure()
param contentStorageConnectionString string

resource plan 'Microsoft.Web/serverfarms@2023-01-01' = {
  name: planName
  location: location
  sku: {
    name: 'Y1'
    tier: 'Dynamic'
  }
  properties: {
    reserved: true
  }
}

resource readerFunctionApp 'Microsoft.Web/sites@2023-01-01' = {
  name: readerFunctionAppName
  location: location
  kind: 'functionapp,linux'
  identity: {
    type: 'UserAssigned'
    userAssignedIdentities: {
      '${readerIdentityResourceId}': {}
    }
  }
  properties: {
    serverFarmId: plan.id
    httpsOnly: true
    siteConfig: {
      linuxFxVersion: 'Node|22'
      appSettings: [
        { name: 'FUNCTIONS_WORKER_RUNTIME', value: 'node' }
        { name: 'FUNCTIONS_EXTENSION_VERSION', value: '~4' }
        { name: 'AzureWebJobsStorage', value: contentStorageConnectionString }
        { name: 'WEBSITE_CONTENTAZUREFILECONNECTIONSTRING', value: contentStorageConnectionString }
        { name: 'WEBSITE_CONTENTSHARE', value: toLower('${readerFunctionAppName}-content') }
        { name: 'READER_MANAGED_IDENTITY_CLIENT_ID', value: readerIdentityClientId }
        { name: 'EVIDENCE_STORAGE_ACCOUNT_URL', value: 'https://${storageAccountName}.table.${environment().suffixes.storage}' }
        { name: 'APPLICATIONINSIGHTS_CONNECTION_STRING', value: appInsightsConnectionString }
        // Catalog/Foundry settings intentionally left as placeholders â€” populate after the
        // allowlisted repo review and Foundry sign-off (docs/architecture.md Â§6).
        { name: 'CATALOG_REPO_OWNER', value: 'coc-ms' }
        { name: 'CATALOG_REPO_NAME', value: 'ALSO-security-policy-templates-navigator' }
      ]
    }
  }
}

resource writerFunctionApp 'Microsoft.Web/sites@2023-01-01' = {
  name: writerFunctionAppName
  location: location
  kind: 'functionapp,linux'
  identity: {
    type: 'UserAssigned'
    userAssignedIdentities: {
      '${writerIdentityResourceId}': {}
    }
  }
  properties: {
    serverFarmId: plan.id
    httpsOnly: true
    siteConfig: {
      linuxFxVersion: 'Node|22'
      appSettings: [
        { name: 'FUNCTIONS_WORKER_RUNTIME', value: 'node' }
        { name: 'FUNCTIONS_EXTENSION_VERSION', value: '~4' }
        { name: 'AzureWebJobsStorage', value: contentStorageConnectionString }
        { name: 'WEBSITE_CONTENTAZUREFILECONNECTIONSTRING', value: contentStorageConnectionString }
        { name: 'WEBSITE_CONTENTSHARE', value: toLower('${writerFunctionAppName}-content') }
        { name: 'WRITER_MANAGED_IDENTITY_CLIENT_ID', value: writerIdentityClientId }
        { name: 'EVIDENCE_STORAGE_ACCOUNT_URL', value: 'https://${storageAccountName}.table.${environment().suffixes.storage}' }
        { name: 'APPLICATIONINSIGHTS_CONNECTION_STRING', value: appInsightsConnectionString }
        { name: 'APPROVAL_EXPIRY_MINUTES', value: '30' }
        { name: 'SECURITY_APPROVER_APP_ROLE', value: 'SecurityApprover' }
      ]
    }
  }
}

output readerFunctionAppName string = readerFunctionApp.name
output writerFunctionAppName string = writerFunctionApp.name
output readerFunctionAppHostName string = readerFunctionApp.properties.defaultHostName
output writerFunctionAppHostName string = writerFunctionApp.properties.defaultHostName
