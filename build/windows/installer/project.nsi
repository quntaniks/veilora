Unicode true

####
## Please note: Template replacements don't work in this file. They are provided with default defines like
## mentioned underneath.
## If the keyword is not defined, "wails_tools.nsh" will populate them with the values from ProjectInfo. 
## If they are defined here, "wails_tools.nsh" will not touch them. This allows to use this project.nsi manually 
## from outside of Wails for debugging and development of the installer.
## 
## For development first make a wails nsis build to populate the "wails_tools.nsh":
## > wails build --target windows/amd64 --nsis
## Then you can call makensis on this file with specifying the path to your binary:
## For a AMD64 only installer:
## > makensis -DARG_WAILS_AMD64_BINARY=..\..\bin\app.exe
## For a ARM64 only installer:
## > makensis -DARG_WAILS_ARM64_BINARY=..\..\bin\app.exe
## For a installer with both architectures:
## > makensis -DARG_WAILS_AMD64_BINARY=..\..\bin\app-amd64.exe -DARG_WAILS_ARM64_BINARY=..\..\bin\app-arm64.exe
####
## The following information is taken from the ProjectInfo file, but they can be overwritten here. 
####
## !define INFO_PROJECTNAME    "MyProject" # Default "{{.Name}}"
## !define INFO_COMPANYNAME    "MyCompany" # Default "{{.Info.CompanyName}}"
## !define INFO_PRODUCTNAME    "MyProduct" # Default "{{.Info.ProductName}}"
## !define INFO_PRODUCTVERSION "1.0.0"     # Default "{{.Info.ProductVersion}}"
## !define INFO_COPYRIGHT      "Copyright" # Default "{{.Info.Copyright}}"
###
## !define PRODUCT_EXECUTABLE  "Application.exe"      # Default "${INFO_PROJECTNAME}.exe"
## !define UNINST_KEY_NAME     "UninstKeyInRegistry"  # Default "${INFO_COMPANYNAME}${INFO_PRODUCTNAME}"
####
## !define REQUEST_EXECUTION_LEVEL "user"            # Default "admin"  see also https://nsis.sourceforge.io/Docs/Chapter4.html
####
## Include the wails tools
####
!define REQUEST_EXECUTION_LEVEL "user"
!include "wails_tools.nsh"

# The version information for this two must consist of 4 parts
VIProductVersion "${INFO_PRODUCTVERSION}.0"
VIFileVersion    "${INFO_PRODUCTVERSION}.0"

VIAddVersionKey "CompanyName"     "${INFO_COMPANYNAME}"
VIAddVersionKey "FileDescription" "${INFO_PRODUCTNAME} Installer"
VIAddVersionKey "ProductVersion"  "${INFO_PRODUCTVERSION}"
VIAddVersionKey "FileVersion"     "${INFO_PRODUCTVERSION}"
VIAddVersionKey "LegalCopyright"  "${INFO_COPYRIGHT}"
VIAddVersionKey "ProductName"     "${INFO_PRODUCTNAME}"

BrandingText "Veilora v${INFO_PRODUCTVERSION}"


!include MUI2.nsh

!define MUI_ICON "..\icon.ico"
!define MUI_UNICON "..\icon.ico"
# !define MUI_WELCOMEFINISHPAGE_BITMAP "resources\leftimage.bmp" #Include this to add a bitmap on the left side of the Welcome Page. Must be a size of 164x314
!define MUI_FINISHPAGE_NOAUTOCLOSE # Wait on the INSTFILES page so the user can take a look into the details of the installation steps
!define MUI_ABORTWARNING # This will warn the user if they exit from the installer.

!insertmacro MUI_PAGE_WELCOME # Welcome to the installer page.
!insertmacro MUI_PAGE_LICENSE "resources\eula.txt" # Adds a EULA page to the installer


!define MUI_PAGE_CUSTOMFUNCTION_SHOW RestrictDirPage
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES

Function RestrictDirPage
!if "${MUI_SYSVERSION}" >= 2.0
SendMessage $mui.DirectoryPage.Directory ${EM_SETREADONLY} 1 0
EnableWindow $mui.DirectoryPage.BrowseButton 0
!else
FindWindow $0 '#32770' '' $HWNDPARENT
GetDlgItem $1 $0 0x3FB
SendMessage $1 ${EM_SETREADONLY} 1 0
GetDlgItem $1 $0 0x3E9
EnableWindow $1 0
!endif
FunctionEnd


!insertmacro MUI_PAGE_FINISH # Finished installation page.

!insertmacro MUI_UNPAGE_INSTFILES # Uinstalling page

!insertmacro MUI_LANGUAGE "English" # Set the Language of the installer

## The following two statements can be used to sign the installer and the uninstaller. The path to the binaries are provided in %1
#!uninstfinalize 'signtool --file "%1"'
#!finalize 'signtool --file "%1"'

Name "${INFO_PRODUCTNAME}"
OutFile "..\..\bin\${INFO_PROJECTNAME}-${ARCH}-installer.exe" # Name of the installer's file.
InstallDir "$LOCALAPPDATA\Programs\${INFO_COMPANYNAME}\${INFO_PRODUCTNAME}"
ShowInstDetails show # This will always show the installation details.

Function .onInit
   !insertmacro wails.checkArchitecture
FunctionEnd

Section
    !insertmacro wails.setShellContext

    !insertmacro wails.webview2runtime

    ; Extract first so cancellation or a locked executable leaves the old version intact.
    InitPluginsDir
    SetOutPath "$PLUGINSDIR"
    AllowSkipFiles off
    !insertmacro wails.files

    CreateDirectory "$INSTDIR"
    SetOutPath "$INSTDIR"
    ClearErrors
    GetTempFileName $0 "$INSTDIR"
    IfErrors stageFailed
    System::Call 'kernel32::CopyFileW(w "$PLUGINSDIR\${PRODUCT_EXECUTABLE}", w r0, i 0) i.r1'
    StrCmp $1 0 stageFailed

    IfFileExists "$INSTDIR\${PRODUCT_EXECUTABLE}" 0 replaceExecutable
    DetailPrint "Updating the existing Veilora installation..."
    StrCpy $2 0
    replaceExecutable:
    ; MOVEFILE_REPLACE_EXISTING | MOVEFILE_WRITE_THROUGH, on the same volume.
    System::Call 'kernel32::MoveFileExW(w r0, w "$INSTDIR\${PRODUCT_EXECUTABLE}", i 9) i.r1'
    StrCmp $1 0 checkWait updateComplete
    checkWait:
    IntOp $2 $2 + 1
    IntCmp $2 10 0 waitMore waitMore
    Goto updateBlocked
    waitMore:
    Sleep 500
    Goto replaceExecutable
    updateBlocked:
    MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "Setup could not replace Veilora.exe. If Veilora is running, choose Quit from its system tray menu, then select Retry. If it is already closed, check write access to the installation folder." /SD IDCANCEL IDRETRY replaceExecutable
    Delete "$0"
    Abort "Update canceled. The existing Veilora executable was preserved."
    stageFailed:
    Delete "$0"
    Abort "Setup could not stage the new executable. Check disk space and folder permissions."
    updateComplete:

    File "..\..\..\COPYING.md"
    File "..\..\..\LICENSE"

    CreateShortcut "$SMPROGRAMS\${INFO_PRODUCTNAME}.lnk" "$INSTDIR\${PRODUCT_EXECUTABLE}"
    CreateShortCut "$DESKTOP\${INFO_PRODUCTNAME}.lnk" "$INSTDIR\${PRODUCT_EXECUTABLE}"

    ; Preserve an existing sign-in preference when upgrading from a portable copy.
    ReadRegStr $0 HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "Veilora"
    ; Older builds registered Zen.exe with these two sign-in arguments.
    ; Match the executable boundary so other programs named Zen are left alone.
    ReadRegStr $1 HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "Zen"
    StrLen $2 '\Zen.exe" --start --hidden'
    StrCpy $3 $1 "" -$2
    StrCmp $3 '\Zen.exe" --start --hidden' migrateZenStartup
    StrLen $2 '\Zen.exe --start --hidden'
    StrCpy $3 $1 "" -$2
    StrCmp $3 '\Zen.exe --start --hidden' migrateZenStartup checkVeiloraStartup
    migrateZenStartup:
    ClearErrors
    WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "Veilora" '"$INSTDIR\${PRODUCT_EXECUTABLE}" --start --hidden'
    IfErrors skipStartupMigration
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "Zen"
    Goto skipStartupMigration
    checkVeiloraStartup:
    StrCmp $0 "" skipStartupMigration
    WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "Veilora" '"$INSTDIR\${PRODUCT_EXECUTABLE}" --start --hidden'
    skipStartupMigration:

    !insertmacro wails.writeUninstaller
SectionEnd

Section "uninstall" 
    !insertmacro wails.setShellContext

    ReadRegStr $0 HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "Veilora"
    StrCmp $0 '"$INSTDIR\${PRODUCT_EXECUTABLE}" --start --hidden' 0 +2
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "Veilora"

    ExecWait 'Taskkill /F /IM "${PRODUCT_EXECUTABLE}" /T' ; Kill the running application if any

    # Run the executable with --uninstall-ca and --uninstall-vpn flags before removing it
    ExecWait '"$INSTDIR\${PRODUCT_EXECUTABLE}" --uninstall-ca'
    ExecWait '"$INSTDIR\${PRODUCT_EXECUTABLE}" --uninstall-vpn'

    RMDir /r "$AppData\${PRODUCT_EXECUTABLE}" # Remove the WebView2 DataPath

    Delete "$INSTDIR\COPYING.md"
    Delete "$INSTDIR\LICENSE"

    RMDir /r $INSTDIR

    RMDir /r "$LOCALAPPDATA\${INFO_PRODUCTNAME}"

    Delete "$SMPROGRAMS\${INFO_PRODUCTNAME}.lnk"
    Delete "$DESKTOP\${INFO_PRODUCTNAME}.lnk"

    !insertmacro wails.deleteUninstaller
SectionEnd
