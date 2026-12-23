; The types in tauri.windows.conf.json open in Yadpad by default. These belong to other programs, such as a code
; editor or Excel, so Yadpad only joins their "Open with" list and never becomes the default by itself.

!define YAD_TEXT "Yadpad.Text"

!macro YAD_EACH_TYPE ACTION
  !insertmacro ${ACTION} "geojson"
  !insertmacro ${ACTION} "jsonl"
  !insertmacro ${ACTION} "ndjson"
  !insertmacro ${ACTION} "jsonc"
  !insertmacro ${ACTION} "json5"
  !insertmacro ${ACTION} "yaml"
  !insertmacro ${ACTION} "yml"
  !insertmacro ${ACTION} "toml"
  !insertmacro ${ACTION} "xml"
  !insertmacro ${ACTION} "csv"
  !insertmacro ${ACTION} "tsv"
  !insertmacro ${ACTION} "srt"
  !insertmacro ${ACTION} "vtt"
  !insertmacro ${ACTION} "properties"
  !insertmacro ${ACTION} "env"
  !insertmacro ${ACTION} "html"
  !insertmacro ${ACTION} "css"
  !insertmacro ${ACTION} "js"
  !insertmacro ${ACTION} "ts"
  !insertmacro ${ACTION} "py"
  !insertmacro ${ACTION} "sql"
!macroend

!macro YAD_OFFER EXT
  WriteRegStr SHELL_CONTEXT "Software\Classes\.${EXT}\OpenWithProgids" "${YAD_TEXT}" ""
!macroend

!macro YAD_WITHDRAW EXT
  DeleteRegValue SHELL_CONTEXT "Software\Classes\.${EXT}\OpenWithProgids" "${YAD_TEXT}"
!macroend

!macro NSIS_HOOK_POSTINSTALL
  WriteRegStr SHELL_CONTEXT "Software\Classes\${YAD_TEXT}" "" "Text file"
  WriteRegStr SHELL_CONTEXT "Software\Classes\${YAD_TEXT}\DefaultIcon" "" "$\"$INSTDIR\${MAINBINARYNAME}.exe$\",0"
  WriteRegStr SHELL_CONTEXT "Software\Classes\${YAD_TEXT}\shell\open\command" "" "$\"$INSTDIR\${MAINBINARYNAME}.exe$\" $\"%1$\""
  !insertmacro YAD_EACH_TYPE YAD_OFFER
  !insertmacro UPDATEFILEASSOC
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  !insertmacro YAD_EACH_TYPE YAD_WITHDRAW
  DeleteRegKey SHELL_CONTEXT "Software\Classes\${YAD_TEXT}"
  !insertmacro UPDATEFILEASSOC
!macroend
