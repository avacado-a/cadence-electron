; Custom NSIS hooks for Cadence Windows Installer
; Automatically detects an existing Cadence installation (per-user or per-machine)
; and updates it directly in-place while preserving user playlists, settings, and session data.

!macro customInstallMode
  !ifndef BUILD_UNINSTALLER
    ; If a single existing installation is detected in the Windows Registry,
    ; lock onto its install scope and existing InstallLocation automatically
    ; so running a newer Setup .exe upgrades Cadence directly in-place.
    ${if} $hasPerUserInstallation == "1"
    ${andIf} $hasPerMachineInstallation == "0"
      StrCpy $isForceCurrentInstall "1"
    ${elseIf} $hasPerMachineInstallation == "1"
    ${andIf} $hasPerUserInstallation == "0"
      StrCpy $isForceMachineInstall "1"
    ${endIf}
  !endif
!macroend

!macro customInit
  !ifndef BUILD_UNINSTALLER
    ; Ensure $INSTDIR targets the detected existing installation directory when upgrading
    ${if} $hasPerUserInstallation == "1"
    ${andIf} $hasPerMachineInstallation == "0"
    ${andIf} $perUserInstallationFolder != ""
      StrCpy $INSTDIR $perUserInstallationFolder
    ${elseIf} $hasPerMachineInstallation == "1"
    ${andIf} $hasPerUserInstallation == "0"
    ${andIf} $perMachineInstallationFolder != ""
      StrCpy $INSTDIR $perMachineInstallationFolder
    ${endIf}
  !endif
!macroend
