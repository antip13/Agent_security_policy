param location string
param readerIdentityName string
param writerIdentityName string

// Two SEPARATE user-assigned managed identities. The reader identity is never granted
// Policy.ReadWrite.ConditionalAccess — this is enforced at Graph app-role-assignment time
// (outside Bicep, via Microsoft Graph PowerShell/CLI against the target tenant's enterprise
// application for each identity), not merely by convention in this file.
resource readerIdentity 'Microsoft.ManagedIdentity/userAssignedIdentities@2023-01-31' = {
  name: readerIdentityName
  location: location
}

resource writerIdentity 'Microsoft.ManagedIdentity/userAssignedIdentities@2023-01-31' = {
  name: writerIdentityName
  location: location
}

output readerIdentityResourceId string = readerIdentity.id
output readerIdentityClientId string = readerIdentity.properties.clientId
output readerIdentityPrincipalId string = readerIdentity.properties.principalId

output writerIdentityResourceId string = writerIdentity.id
output writerIdentityClientId string = writerIdentity.properties.clientId
output writerIdentityPrincipalId string = writerIdentity.properties.principalId
