# EasyWorship 8 features

What the app does, read from its 183 `Action_*Execute` handlers and its unit
names (`reference/extract/app/strings*.txt`). These are names, not observed
behaviour. Run the real app to confirm details.

The **Port** column gives the phase in [plan.md](plan.md) that builds each
feature, or "later" for those outside the first release.

## Main window

From the unit and splitter names:

- Libraries along the bottom: `SplitterPanel_ScheduleAndResource`.
- The schedule on the left.
- Preview in the middle and Live on the right:
  `SplitterPanel_LiveOutputAndSchedule`, `EWframe.LivePreview`,
  `EWframe.LiveOutput`.

| Area                    | Handlers and units                                                                                                                                                                                                                                                                                             | Port  |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----- |
| **Songs**               | `ResourceSongAdd/Edit/Delete`, `ResourceSongAddWeb` (SongSelect, `EW.SongSelectParser`), `EW.AdvEditRTFSong` (lyrics editor), `EW.SongLabels` (Verse/Chorus labels), `ResetSongsTheme`                                                                                                                          | 1–4   |
| **Scripture**           | `EWctrl.ScriptureLibrary`, `ScriptureSelector` (type a reference), `AddBibles`, `InstallBiblesFromDisk`, `EW.BibleDownloadHelper`, `HideBible`                                                                                                                                                                  | 1–3   |
| **Media**               | `ResourceImageAdd`, `ResourceVideoAdd`, `ResourceAudioAdd`, `ResourceFeedAdd` (camera/capture), `ResourceDVDAdd`, `ResourceMediaSetAs{Song,Scripture,Presentation,Logo}BK`                                                                                                                                      | 2–3   |
| **Presentations**       | `ResourcePresentationNew/Edit/Import/Export`, `ResourcePowerPointImport` (`EW.PPTXReader`), `EWform.PresentationEditor`, `NewSlide`, `DuplicateSlide`, `DeleteSlide`                                                                                                                                          | 4     |
| **Themes**              | Song, scripture and presentation themes, plus an "alternate" theme of each kind: `ResourceThemeSetAs{,Alt}{Song,Scripture,Presentation}Theme`, `ResourceThemeImport/Export`, `CopyToTheme`, `EditSlideLayout`, `ReApplyLayoutTo{Slide,Element}`                                                                 | 2–4   |
| **Schedule**            | `ScheduleNew/Open/Save/SaveAs/Close`, `ScheduleAdd{Media,Presentation,PowerPoint}`, `ScheduleMoveUp/Down`, `ScheduleDelete/Duplicate`, `ScheduleNoteEdit`, `ScheduleTitleEdit`, `ScheduleImportFile`, `ExportPackedSchedule` (`.ewpck`), `CheckScheduleForChanges`, `PrintScheduleSummary/Details` | 3, 5  |
| **Live output**         | `GoLive`, `ShowLiveOutput`, `BackoutLiveOutput` (Black), `ClearTextOnLiveOutput` (Clear), `LogoOnLiveOutput` (Logo), `ViewLivePreview`, `ShowHidePreview`, `EWform.AlphaOutput` (key/fill output), NDI                                                                                                     | 2–3   |
| **Transitions**         | `EW.PresentationsTransition8`, the 10 shaders in [formats.md](formats.md#transitions), per slide or from Options                                                                                                                                                                                              | 4     |
| **Slide editor**        | Element align, distribute, z-order, lock: `Element*`, `Distribute*`, `LockElement`. Inspector: Fill, Border, Shadow, Reflection, Text (font, margins, outline, auto-size, bullets). Shapes (`EWframe.ShapeSelector`). Undo/redo                                                                              | 4     |
| **Alerts**              | `MessageAlert`, `NurseryAlert`, `FoldBackAlert`, `EditAlerts` (`EW.Alerts`, `EW.NurseryAlerts`, `EW.MessageAlerts`), message tokens                                                                                                                                                                            | later |
| **Stage display**       | FoldBack: `FoldbackSettings.db`, `etFoldBackTarget`                                                                                                                                                                                                                                                           | later |
| **Clocks and tokens**   | `EW.Clock`, `EW.TokenData`, `EWform.TokenEdit`, service intervals                                                                                                                                                                                                                                             | later |
| **Collections**         | `Collection{NewCollection,NewFolder,Rename,Delete,Duplicate}`, tags                                                                                                                                                                                                                                          | later |
| **Remote control**      | `RemoteControlEnabled`, `EW.RemoteServer`, Bonjour discovery, `EW.RemoteStream`                                                                                                                                                                                                                              | later |
| **MIDI**                | `EW.MidiControl`, Ableton export                                                                                                                                                                                                                                                                             | no    |
| **Reporting**           | `PrintSongActivity`, `SaveSongActivity`, `PrintSongList` (CCLI)                                                                                                                                                                                                                                              | later |
| **Profiles**            | `ProfileMgr`, `EWform.ProfileEdit`, conversion from EW 2009/6/7 (`EW.ConvertMain`, `EW.ConvertSettings5/6`)                                                                                                                                                                                                  | later |
| **Licensing and cloud** | `RegisterProducts`, `EW.SerialNumber7`, `EW.CloudHelper`, `EW.Telemetry`, the integrated web store                                                                                                                                                                                                            | no    |

## Out of scope

- Licensing, product keys, telemetry, the EasyWorship web store, and the
  bundled content: the Bibles, demo songs and media.
- PowerPoint automation through AppleScript. The port may import `.pptx`
  itself later.
- DVD playback.
