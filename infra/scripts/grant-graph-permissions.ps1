<#
.SYNOPSIS
  Grants the least-privilege Microsoft Graph application permissions to the reader and writer
  managed identities, after infra/main.bicep has created them.

.DESCRIPTION
  ARM/Bicep cannot assign Microsoft Graph application permissions (app roles) directly. This
  script performs that step using the Microsoft Graph PowerShell SDK, against the target
  NON-PRODUCTION tenant only.

  Reader identity  -> Policy.Read.All, LicenseAssignment.Read.All
  Writer identity  -> Policy.Read.All, Policy.ReadWrite.ConditionalAccess

  Per docs/architecture.md §6, the Policy.ReadWrite.ConditionalAccess dependency has a known Graph
  documentation caveat — prove this grant works end-to-end in the target tenant during Week 1
  (docs/delivery-plan.md) before relying on it.

.PARAMETER ReaderIdentityObjectId
  Object ID (service principal / enterprise application object ID, NOT client ID) of the reader
  user-assigned managed identity.

.PARAMETER WriterIdentityObjectId
  Object ID (service principal object ID) of the writer user-assigned managed identity.

.EXAMPLE
  ./grant-graph-permissions.ps1 -ReaderIdentityObjectId <guid> -WriterIdentityObjectId <guid>
#>
param(
  [Parameter(Mandatory = $true)]
  [string]$ReaderIdentityObjectId,

  [Parameter(Mandatory = $true)]
  [string]$WriterIdentityObjectId
)

Import-Module Microsoft.Graph.Applications -ErrorAction Stop

Connect-MgGraph -Scopes "AppRoleAssignment.ReadWrite.All", "Application.Read.All"

$graphServicePrincipal = Get-MgServicePrincipal -Filter "appId eq '00000003-0000-0000-c000-000000000000'"

function Grant-AppRole {
  param(
    [string]$PrincipalObjectId,
    [string]$AppRoleValue
  )
  $appRole = $graphServicePrincipal.AppRoles | Where-Object { $_.Value -eq $AppRoleValue }
  if (-not $appRole) {
    throw "App role '$AppRoleValue' not found on Microsoft Graph service principal."
  }
  New-MgServicePrincipalAppRoleAssignment -ServicePrincipalId $PrincipalObjectId `
    -PrincipalId $PrincipalObjectId `
    -ResourceId $graphServicePrincipal.Id `
    -AppRoleId $appRole.Id
  Write-Host "Granted $AppRoleValue to principal $PrincipalObjectId"
}

Grant-AppRole -PrincipalObjectId $ReaderIdentityObjectId -AppRoleValue "Policy.Read.All"
Grant-AppRole -PrincipalObjectId $ReaderIdentityObjectId -AppRoleValue "LicenseAssignment.Read.All"

Grant-AppRole -PrincipalObjectId $WriterIdentityObjectId -AppRoleValue "Policy.Read.All"
Grant-AppRole -PrincipalObjectId $WriterIdentityObjectId -AppRoleValue "Policy.ReadWrite.ConditionalAccess"

Write-Host "Done. Verify grants in the target tenant's Entra admin center before running any discovery/deploy calls."
