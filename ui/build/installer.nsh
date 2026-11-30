!ifndef BUILD_UNINSTALLER
; The caller provides an empty private stage directory. This user-level branch
; runs before application locks, elevation, uninstallation and shortcut changes.
!macro preInit
  ReadEnvStr $0 "MOSS_SETUP_STAGE"
  ${If} $0 != ""
    ReadEnvStr $1 "MOSS_SETUP_STAGE_VERSION"
    StrCmp $1 "${VERSION}" 0 moss_stage_failed
    IfFileExists "$0\.moss-stage" 0 moss_stage_failed
    InitPluginsDir
    ClearErrors
    SetOutPath "$0"
    IfErrors moss_stage_failed
    !ifdef COMPRESS
      SetCompress off
    !endif
    File /oname=$PLUGINSDIR\moss-stage.7z "${APP_64}"
    !ifdef COMPRESS
      SetCompress "${COMPRESS}"
    !endif
    Nsis7z::Extract "$PLUGINSDIR\moss-stage.7z"
    IfFileExists "$OUTDIR\resources\app.asar" 0 moss_stage_failed
    IfFileExists "$OUTDIR\Moss.exe" 0 moss_stage_failed
    SetErrorLevel 0
    Quit
    moss_stage_failed:
    SetErrorLevel 2
    Quit
  ${EndIf}
!macroend

!macro customHeader
  Function PrepareMossInstallation
    ClearErrors
    ExecWait '"$INSTDIR\versions\${VERSION}\${APP_EXECUTABLE_FILENAME}" --prepare-install' $9
    ${If} ${Errors}
      StrCpy $9 1
    ${EndIf}
  FunctionEnd
!macroend

!macro customInstall
  SetOutPath "$TEMP"
  CreateDirectory "$INSTDIR\versions\${VERSION}"
  ClearErrors
  !include "${BUILD_RESOURCES_DIR}\windows\payload.nsh"
  CopyFiles /SILENT "$INSTDIR\versions\${VERSION}\resources\MossLauncher.exe" "$INSTDIR\Moss.exe"
  IfErrors moss_layout_failed
  FileOpen $0 "$INSTDIR\moss-current" w
  IfErrors moss_layout_failed
  FileWrite $0 "${VERSION}"
  FileClose $0
  FileOpen $0 "$INSTDIR\versions\${VERSION}\.moss-prepared" w
  FileWrite $0 "installed"
  FileClose $0
  Goto moss_layout_ready
  moss_layout_failed:
    SetErrorLevel 1
    Abort
  moss_layout_ready:
  SetDetailsPrint textonly
  DetailPrint "Preparing Node.js, Python, Git Bash and bundled Apps..."
  SetDetailsPrint none

  moss_prepare_retry:
    StrCpy $9 1
    ${If} ${UAC_IsInnerInstance}
      !insertmacro UAC_AsUser_Call Function PrepareMossInstallation ${UAC_SYNCREGISTERS}|${UAC_SYNCINSTDIR}
    ${Else}
      Call PrepareMossInstallation
    ${EndIf}
    ${If} $9 != 0
      ${IfNot} ${Silent}
        MessageBox MB_RETRYCANCEL|MB_ICONSTOP "Moss setup could not prepare the bundled components. See .moss\logs\moss.log in your user folder." IDRETRY moss_prepare_retry
      ${EndIf}
      SetErrorLevel 1
      Abort
    ${EndIf}
!macroend
!endif
