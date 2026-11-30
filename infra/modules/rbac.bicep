param storageAccountName string
param readerIdentityPrincipalId string
param writerIdentityPrincipalId string

resource storageAccount 'Microsoft.Storage/storageAccounts@2023-01-01' existing = {
  name: storageAccountName
}

// Storage Table Data Contributor — both identities need to read/write evidence records.
var storageTableDataContributorRoleId = '0a9a7e1f-b9d0-4cc4-a60d-0319b160aaa3'
// Storage Blob Data Contributor — both identities need to read/write raw snapshots/evidence exports.
var storageBlobDataContributorRoleId = 'ba92f5b4-2d11-453d-a403-e96b0029c9fe'

resource readerTableAccess 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(storageAccount.id, readerIdentityPrincipalId, storageTableDataContributorRoleId)
  scope: storageAccount
  properties: {
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', storageTableDataContributorRoleId)
    principalId: readerIdentityPrincipalId
    principalType: 'ServicePrincipal'
  }
}

resource writerTableAccess 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(storageAccount.id, writerIdentityPrincipalId, storageTableDataContributorRoleId)
  scope: storageAccount
  properties: {
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', storageTableDataContributorRoleId)
    principalId: writerIdentityPrincipalId
    principalType: 'ServicePrincipal'
  }
}

resource readerBlobAccess 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(storageAccount.id, readerIdentityPrincipalId, storageBlobDataContributorRoleId)
  scope: storageAccount
  properties: {
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', storageBlobDataContributorRoleId)
    principalId: readerIdentityPrincipalId
    principalType: 'ServicePrincipal'
  }
}

resource writerBlobAccess 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(storageAccount.id, writerIdentityPrincipalId, storageBlobDataContributorRoleId)
  scope: storageAccount
  properties: {
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', storageBlobDataContributorRoleId)
    principalId: writerIdentityPrincipalId
    principalType: 'ServicePrincipal'
  }
}

// NOTE: Microsoft Graph application-permission grants (Policy.Read.All,
// LicenseAssignment.Read.All for the reader identity; Policy.Read.All,
// Policy.ReadWrite.ConditionalAccess for the writer identity) are NOT expressible as ARM/Bicep
// role assignments — they are Microsoft Graph app role assignments against each managed identity's
// service principal. Run infra/scripts/grant-graph-permissions.ps1 after this deployment.
