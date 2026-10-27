# EasyWorship 8 features

What the app does, read from its 183 `Action_*Execute` handlers and its unit
names (`reference/extract/app/strings*.txt`). These are names, not observed
behaviour. Run the real app to confirm details.

The **Port** column says what the port has (27 October 2026); see
[plan.md](plan.md) for the details.

## Main window

From the unit and splitter names:

- Libraries along the bottom: `SplitterPanel_ScheduleAndResource`.
- The schedule on the left.
- Preview in the middle and Live on the right:
  `SplitterPanel_LiveOutputAndSchedule`, `EWframe.LivePreview`,
  `EWframe.LiveOutput`.

| Area                    | Handlers and units                                                                                                                                                                                                                                                                                             | Port  |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----- |
| **Songs**               | `ResourceSongAdd/Edit/Delete`, `ResourceSongAddWeb` (SongSelect, `EW.SongSelectParser`), `EW.AdvEditRTFSong` (lyrics editor), `EW.SongLabels` (Verse/Chorus labels), `ResetSongsTheme`                                                                                                                          | done: import, search, editor; SongSelect no |
| **Scripture**           | `EWctrl.ScriptureLibrary`, `ScriptureSelector` (type a reference), `AddBibles`, `InstallBiblesFromDisk`, `EW.BibleDownloadHelper`, `HideBible`                                                                                                                                                                  | done: .ewb, free Bibles (Zefania XML), references; EasyWorship's Bible download no |
| **Media**               | `ResourceImageAdd`, `ResourceVideoAdd`, `ResourceAudioAdd`, `ResourceFeedAdd` (camera/capture), `ResourceDVDAdd`, `ResourceMediaSetAs{Song,Scripture,Presentation,Logo}BK`                                                                                                                                      | done: pictures and video (import, add, delete), logo; audio, feeds and DVD no |
| **Presentations**       | `ResourcePresentationNew/Edit/Import/Export`, `ResourcePowerPointImport` (`EW.PPTXReader`), `EWform.PresentationEditor`, `NewSlide`, `DuplicateSlide`, `DeleteSlide`                                                                                                                                          | done: import, show, delete, PowerPoint (.pptx) import; a slide editor no |
| **Themes**              | Song, scripture and presentation themes, plus an "alternate" theme of each kind: `ResourceThemeSetAs{,Alt}{Song,Scripture,Presentation}Theme`, `ResourceThemeImport/Export`, `CopyToTheme`, `EditSlideLayout`, `ReApplyLayoutTo{Slide,Element}`                                                                 | done: import, editor, defaults, per item |
| **Schedule**            | `ScheduleNew/Open/Save/SaveAs/Close`, `ScheduleAdd{Media,Presentation,PowerPoint}`, `ScheduleMoveUp/Down`, `ScheduleDelete/Duplicate`, `ScheduleNoteEdit`, `ScheduleTitleEdit`, `ScheduleImportFile`, `ExportPackedSchedule` (`.ewpck`), `CheckScheduleForChanges`, `PrintScheduleSummary/Details` | done: saved schedules (synced), own files, .ewsx (untried on a real one); printing no |
| **Live output**         | `GoLive`, `ShowLiveOutput`, `BackoutLiveOutput` (Black), `ClearTextOnLiveOutput` (Clear), `LogoOnLiveOutput` (Logo), `ViewLivePreview`, `ShowHidePreview`, `EWform.AlphaOutput` (key/fill output), NDI                                                                                                     | done: output, Black, Clear, Logo; key/fill and NDI no |
| **Transitions**         | `EW.PresentationsTransition8`, the 10 shaders in [formats.md](formats.md#transitions), per slide or from Options                                                                                                                                                                                              | done: all ten, per slide |
| **Slide editor**        | Element align, distribute, z-order, lock: `Element*`, `Distribute*`, `LockElement`. Inspector: Fill, Border, Shadow, Reflection, Text (font, margins, outline, auto-size, bullets). Shapes (`EWframe.ShapeSelector`). Undo/redo                                                                              | themes only (no free slide editor) |
| **Alerts**              | `MessageAlert`, `NurseryAlert`, `FoldBackAlert`, `EditAlerts` (`EW.Alerts`, `EW.NurseryAlerts`, `EW.MessageAlerts`), message tokens                                                                                                                                                                            | done: message, nursery |
| **Stage display**       | FoldBack: `FoldbackSettings.db`, `etFoldBackTarget`                                                                                                                                                                                                                                                           | done |
| **Clocks and tokens**   | `EW.Clock`, `EW.TokenData`, `EWform.TokenEdit`, service intervals                                                                                                                                                                                                                                             | stage clock and countdown |
| **Collections**         | `Collection{NewCollection,NewFolder,Rename,Delete,Duplicate}`, tags                                                                                                                                                                                                                                          | done: collections of songs, tag filter; folders no |
| **Remote control**      | `RemoteControlEnabled`, `EW.RemoteServer`, Bonjour discovery, `EW.RemoteStream`                                                                                                                                                                                                                              | done: phone remote (desktop) |
| **MIDI**                | `EW.MidiControl`, Ableton export                                                                                                                                                                                                                                                                             | no |
| **Reporting**           | `PrintSongActivity`, `SaveSongActivity`, `PrintSongList` (CCLI)                                                                                                                                                                                                                                              | no |
| **Profiles**            | `ProfileMgr`, `EWform.ProfileEdit`, conversion from EW 2009/6/7 (`EW.ConvertMain`, `EW.ConvertSettings5/6`)                                                                                                                                                                                                  | import a profile folder |
| **Licensing and cloud** | `RegisterProducts`, `EW.SerialNumber7`, `EW.CloudHelper`, `EW.Telemetry`, the integrated web store                                                                                                                                                                                                            | no |

## Out of scope

- Licensing, product keys, telemetry, the EasyWorship web store, and the
  bundled content: the Bibles, demo songs and media.
- PowerPoint automation through AppleScript. The port imports `.pptx` files
  itself instead.
- DVD playback.
