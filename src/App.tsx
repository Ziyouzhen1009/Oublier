import { type DragEvent, type WheelEvent } from "react";
import { AnimatePresence, motion } from "motion/react";
import { SketchPanel } from "@/design-system/SketchPanel";
import { usePlayerController } from "@/core/usePlayerController";
import { TopBar } from "@/components/hud/TopBar";
import { ControlIsland } from "@/components/hud/ControlIsland";
import { PlaylistDrawer } from "@/components/hud/PlaylistDrawer";
import { VideoSettingsDrawer } from "@/components/hud/VideoSettingsDrawer";
import { AudioSettingsDrawer } from "@/components/hud/AudioSettingsDrawer";
import { ToastPill } from "@/components/hud/ToastPill";
import { WindowResizeHandles } from "@/components/hud/WindowResizeHandles";
import { SanctuaryStage } from "@/stages/SanctuaryStage";
import { LibraryStage } from "@/stages/LibraryStage";
import { CinemaStage } from "@/stages/CinemaStage";
import { SoundscapeStage } from "@/stages/SoundscapeStage";
import "./app.css";
import "./styles/sketch-stages.css";

export function App() {
  const player = usePlayerController();

  // Browser HTML5 drag-drop fallback (native Tauri drag-drop works via Rust events)
  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (!player.isDraggingFile) {
      player.setIsDraggingFile(true);
    }
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    if (e.currentTarget === e.target) {
      player.setIsDraggingFile(false);
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    player.setIsDraggingFile(false);
    if (e.dataTransfer?.files && e.dataTransfer.files.length > 0) {
      player.openBrowserFiles(e.dataTransfer.files);
    }
  };

  const handleWheel = (e: WheelEvent<HTMLDivElement>) => {
    if (!player.media || player.stage === "library") return;
    const target = e.target as HTMLElement;
    if (
      target.closest(".control-island") ||
      target.closest(".playlist-drawer") ||
      target.closest(".video-settings-drawer") ||
      target.closest(".audio-settings-drawer") ||
      target.closest(".lyrics-scroll-viewport") ||
      target.closest(".subtitle-popover")
    ) {
      return;
    }
    if (player.stage === "cinema" && player.prefs.wheelAction === "seek") {
      const step = player.prefs.seekStep;
      player.seekBy(e.deltaY < 0 ? step : -step);
      return;
    }
    const delta = e.deltaY < 0 ? 0.05 : -0.05;
    player.setVolume(player.volume + delta);
  };

  const isWidgetMode = player.stage === "sanctuary";
  const isLibraryMode = player.stage === "library";
  const isCompactFloating = player.isPip || player.isAudioMini;

  const shellTheme = isWidgetMode
    ? "widget"
    : isLibraryMode
      ? "library"
      : player.stage === "soundscape"
        ? "soundscape"
        : "cinema";

  const isWindowExpanded = !isWidgetMode && (player.isMaximized || player.isFullscreen);

  return (
    <div
      className="oublier-shell"
      data-theme={shellTheme}
      data-mpv={player.useMpv ? "true" : "false"}
      data-pip={player.isPip ? "true" : "false"}
      data-audio-mini={player.isAudioMini ? "true" : "false"}
      data-expanded={isWindowExpanded ? "true" : "false"}
      onMouseMove={player.wakeHud}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      onWheel={handleWheel}
    >
      {/* Crisp subtle window hairline frame (hidden in transparent floating sprite & audio mini) */}
      {!isWidgetMode && !player.isAudioMini && (
        <div className="window-chamfer-frame" aria-hidden="true" />
      )}

      {/* 8-direction invisible edge & corner resize handles for frameless Windows resizing */}
      <WindowResizeHandles disabled={isWidgetMode || isWindowExpanded || player.isAudioMini} />

      {/* Frameless Floating Hand-Drawn Top Bar (hidden in widget, library, PiP & AudioMini) */}
      {!isWidgetMode && !isLibraryMode && !isCompactFloating && (
        <TopBar
          visible={player.hudVisible}
          stage={player.stage}
          media={player.media}
          playlistIndex={player.activeIndex}
          playlistCount={player.playlist.length}
          isMaximized={player.isMaximized}
          isFullscreen={player.isFullscreen}
          isPinned={player.isPinned}
          onBack={() => void player.openLibrary()}
          onOpenFile={() => void player.openFilePicker()}
          onTogglePlaylist={player.togglePlaylistDrawer}
          onTogglePin={() => void player.togglePin()}
          onMinimize={player.handleMinimize}
          onToggleMaximize={() => void player.handleToggleMaximize()}
          onClose={player.handleClose}
          onHoverChange={player.setHudHovered}
        />
      )}

      {/* Fleeting Hand-Drawn HUD feedback stamp */}
      {!isWidgetMode && !player.isAudioMini && <ToastPill toast={player.toast} />}

      {/* Four Adaptive Stages: Sprite | Library | Cinema | Soundscape */}
      <main className="stage-viewport">
        <AnimatePresence mode="wait">
          {player.stage === "sanctuary" && (
            <SanctuaryStage
              key="sanctuary"
              isDraggingFile={player.isDraggingFile}
              errorMessage={player.errorMessage}
              onOpenHome={() => void player.openLibrary()}
              onClose={player.handleClose}
            />
          )}

          {player.stage === "library" && (
            <LibraryStage
              key="library"
              activeMedia={player.media}
              activeAudioMeta={player.audioMeta}
              isPlaying={player.isPlaying}
              hasMultiple={player.playlist.length > 1}
              isDraggingFile={player.isDraggingFile}
              recentItems={player.recentItems}
              isMaximized={player.isMaximized}
              isFullscreen={player.isFullscreen}
              isPinned={player.isPinned}
              audioOutput={player.audioOutput}
              audioDevices={player.audioDevices}
              prefs={player.prefs}
              onRefreshAudioDevices={player.refreshAudioDevices}
              onSelectAudioOutputDevice={player.selectAudioOutputDevice}
              onToggleWasapiExclusive={player.toggleWasapiExclusive}
              onUpdatePrefs={player.updatePrefs}
              onPlayItems={(paths, activePath, sourceLabel) =>
                void player.playFromLibrary(paths, activePath, sourceLabel)
              }
              onPlaySinglePath={(path) => void player.openLocalPaths([path])}
              onClearRecent={player.clearRecentItems}
              onResumePlaybackView={() => void player.closeLibrary()}
              onTogglePlay={() => player.togglePlay(false)}
              onPrevious={player.playPrevious}
              onNext={() => player.playNext(true)}
              onOpenFilePicker={() => void player.openFilePicker()}
              onTogglePin={() => void player.togglePin()}
              onMinimize={player.handleMinimize}
              onToggleMaximize={() => void player.handleToggleMaximize()}
              onClose={player.handleClose}
            />
          )}

          {player.stage === "cinema" && player.media && (
            <CinemaStage
              key={`cinema-${player.media.id}`}
              media={player.media}
              useMpv={player.useMpv}
              isPip={player.isPip}
              isPlaying={player.isPlaying}
              streamSrc={player.resolvedSrc}
              currentTime={player.currentTime}
              duration={player.duration}
              muted={player.muted}
              volume={player.volume}
              seekStep={player.prefs.seekStep}
              subtitleCues={player.subtitleCues}
              videoSettings={player.videoSettings}
              isLoading={player.isLoading}
              errorMessage={player.errorMessage}
              canInstallCodec={player.canInstallCodec}
              isInstallingCodec={player.isInstallingCodec}
              hudVisible={player.hudVisible}
              centerPulse={player.centerPulse}
              bindMediaElement={player.bindMediaElement}
              onTogglePlay={(withPulse) => {
                if (player.videoSettingsOpen) {
                  player.closeVideoSettingsDrawer();
                  return;
                }
                if (player.subtitleMenuOpen) {
                  player.closeSubtitleMenu();
                  return;
                }
                if (player.playlistOpen) {
                  player.closePlaylistDrawer();
                  return;
                }
                player.togglePlay(withPulse);
              }}
              onSeekTo={player.seekTo}
              onSeekBy={player.seekBy}
              onToggleMute={player.toggleMute}
              onToggleFullscreen={() => void player.toggleFullscreen()}
              onTogglePip={() => void player.togglePip()}
              onStopAndCollapse={() => void player.quitApp()}
              onOpenFile={() => void player.openFilePicker()}
              onInstallCodec={() => void player.installCodecAndRetry()}
            />
          )}

          {player.stage === "soundscape" && player.media && (
            <SoundscapeStage
              key={`soundscape-${player.media.id}`}
              media={player.media}
              useNativeAudio={player.useNativeAudio}
              isAudioMini={player.isAudioMini}
              nativeAudioState={player.nativeAudioState}
              streamSrc={player.resolvedSrc}
              currentTime={player.currentTime}
              duration={player.duration}
              isPlaying={player.isPlaying}
              hasMultiple={player.playlist.length > 1}
              errorMessage={player.errorMessage}
              canInstallCodec={player.canInstallCodec}
              isInstallingCodec={player.isInstallingCodec}
              audioMeta={player.audioMeta}
              lyricsVisible={player.lyricsVisible}
              bindMediaElement={player.bindMediaElement}
              onTogglePlay={() => {
                if (player.audioSettingsOpen) {
                  player.closeAudioSettingsDrawer();
                  return;
                }
                if (player.playlistOpen) {
                  player.closePlaylistDrawer();
                  return;
                }
                player.togglePlay(false);
              }}
              onPrevious={player.playPrevious}
              onNext={() => player.playNext(true)}
              onSeekTo={player.seekTo}
              onToggleAudioMini={() => void player.toggleAudioMini()}
              onToggleFullscreen={() => void player.toggleFullscreen()}
              onStopAndCollapse={() => void player.quitApp()}
              onOpenFile={() => void player.openFilePicker()}
              onInstallCodec={() => void player.installCodecAndRetry()}
            />
          )}
        </AnimatePresence>
      </main>

      {/* Floating Right-Edge Hand-Drawn Playlist Drawer */}
      {!isCompactFloating && !isLibraryMode && (
        <PlaylistDrawer
          open={player.playlistOpen}
          items={player.playlist}
          activeIndex={player.activeIndex}
          sourceLabel={player.playlistLabel}
          isPlaying={player.isPlaying}
          onSelect={player.selectPlaylistIndex}
          onOpenFiles={() => void player.openFilePicker()}
          onClose={player.closePlaylistDrawer}
          onHoverChange={player.setHudHovered}
        />
      )}

      {/* Hand-Drawn Monochrome Video Quick Settings Drawer */}
      {player.stage === "cinema" && !player.isPip && (
        <VideoSettingsDrawer
          open={player.videoSettingsOpen}
          useMpv={player.useMpv}
          mpvAvailable={player.mpvAvailable}
          isInstallingMpv={player.isInstallingMpv}
          videoSettings={player.videoSettings}
          prefs={player.prefs}
          volume={player.volume}
          abLoopA={player.abLoopA}
          abLoopB={player.abLoopB}
          currentTime={player.currentTime}
          videoMeta={player.videoMeta}
          mpvAudioTracks={player.mpvAudioTracks}
          activeAudioId={player.activeAudioId}
          mpvSubtitleTracks={player.mpvSubtitleTracks}
          activeMpvSubtitleId={player.activeMpvSubtitleId}
          fallbackSubtitleTracks={player.subtitleTracks}
          activeFallbackSubtitleId={player.activeSubtitleId}
          isPip={player.isPip}
          onClose={player.closeVideoSettingsDrawer}
          onHoverChange={player.setHudHovered}
          onAspectChange={player.setAspectMode}
          onRotateBy={player.rotateVideoBy}
          onToggleFlipH={player.toggleFlipH}
          onToggleFlipV={player.toggleFlipV}
          onEqChange={player.updateVideoEq}
          onResetVideo={player.resetVideoAdjustments}
          onHwdecChange={player.setHwdecMode}
          onToggleDeinterlace={player.toggleDeinterlace}
          onSelectAudioTrack={player.selectAudioTrack}
          onVolumeChange={(v) => player.setVolume(v, true)}
          onAudioDelayChange={player.setAudioDelay}
          onSelectSubtitleTrack={player.selectSubtitleTrack}
          onPickExternalSubtitle={() => void player.pickExternalSubtitle()}
          onSubDelayChange={player.setSubtitleDelay}
          onSubScaleChange={player.setSubtitleScale}
          onSubPosChange={player.setSubtitlePos}
          onSetAbPoint={player.setAbLoopPoint}
          onClearAbLoop={player.clearAbLoop}
          onFrameStep={player.stepFrame}
          onTakeScreenshot={(withSubs) => void player.takeScreenshot(withSubs)}
          onTogglePip={() => void player.togglePip()}
          onUpdatePrefs={player.updatePrefs}
          onInstallMpv={() => void player.installMpvAndSwitch()}
        />
      )}

      {/* Hand-Drawn Monochrome Hi-Fi Audio Settings & 10-Band EQ Drawer */}
      {player.stage === "soundscape" && !player.isAudioMini && (
        <AudioSettingsDrawer
          open={player.audioSettingsOpen}
          useNativeAudio={player.useNativeAudio}
          audioState={player.nativeAudioState}
          dsp={player.audioDsp}
          outputConfig={player.audioOutput}
          devices={player.audioDevices}
          sleepMode={player.sleepMode}
          sleepRemainingSec={player.sleepRemainingSec}
          isAudioMini={player.isAudioMini}
          onClose={player.closeAudioSettingsDrawer}
          onHoverChange={player.setHudHovered}
          onUpdateDsp={player.updateAudioDspConfig}
          onSetEqBand={player.setAudioEqBand}
          onApplyPreset={player.applyAudioEqPreset}
          onResetDsp={player.resetAudioDsp}
          onRefreshDevices={player.refreshAudioDevices}
          onSelectDevice={player.selectAudioOutputDevice}
          onToggleExclusive={player.toggleWasapiExclusive}
          onSetCrossfade={player.setAudioCrossfade}
          onSetSleepTimer={player.setSleepTimer}
          onToggleAudioMini={() => void player.toggleAudioMini()}
        />
      )}

      {/* Unified Floating Hand-Drawn Control Island */}
      <AnimatePresence>
        {player.media && !isLibraryMode && !isCompactFloating && (
          <ControlIsland
            visible={player.hudVisible}
            stage={player.stage}
            useMpv={player.useMpv}
            useNativeAudio={player.useNativeAudio}
            thumbBaseUrl={player.thumbBaseUrl}
            seekStep={player.prefs.seekStep}
            isPlaying={player.isPlaying}
            currentTime={player.currentTime}
            duration={player.duration}
            buffered={player.buffered}
            abLoopA={player.abLoopA}
            abLoopB={player.abLoopB}
            volume={player.volume}
            muted={player.muted}
            playbackRate={player.playbackRate}
            playMode={player.playMode}
            playlistCount={player.playlist.length}
            playlistOpen={player.playlistOpen}
            videoSettingsOpen={player.videoSettingsOpen}
            audioSettingsOpen={player.audioSettingsOpen}
            audioEqActive={player.audioEqActive}
            isPip={player.isPip}
            isAudioMini={player.isAudioMini}
            mpvSubtitleTracks={player.mpvSubtitleTracks}
            activeMpvSubtitleId={player.activeMpvSubtitleId}
            subtitleTracks={player.subtitleTracks}
            activeSubtitleId={player.activeSubtitleId}
            subtitleLoading={player.subtitleLoading}
            subtitleMenuOpen={player.subtitleMenuOpen}
            hasLyrics={Boolean(player.audioMeta && player.audioMeta.lyrics.length > 0)}
            lyricsVisible={player.lyricsVisible}
            isFullscreen={player.isFullscreen}
            onTogglePlay={() => player.togglePlay(false)}
            onSeekTo={player.seekTo}
            onSeekBy={player.seekBy}
            onPrevious={player.playPrevious}
            onNext={() => player.playNext(true)}
            onVolumeChange={(v) => player.setVolume(v, true)}
            onToggleMute={player.toggleMute}
            onCycleRate={player.cyclePlaybackRate}
            onCyclePlayMode={player.cyclePlayMode}
            onTogglePlaylist={player.togglePlaylistDrawer}
            onToggleVideoSettings={player.toggleVideoSettingsDrawer}
            onToggleAudioSettings={player.toggleAudioSettingsDrawer}
            onTogglePip={() => void player.togglePip()}
            onToggleAudioMini={() => void player.toggleAudioMini()}
            onToggleSubtitleMenu={player.toggleSubtitleMenu}
            onSelectSubtitle={player.selectSubtitleTrack}
            onPickExternalSubtitle={() => void player.pickExternalSubtitle()}
            onToggleLyrics={() => void player.toggleLyricsOrPick()}
            onToggleFullscreen={() => void player.toggleFullscreen()}
            onHoverChange={player.setHudHovered}
          />
        )}
      </AnimatePresence>

      {/* Active drag overlay when window is expanded (playing or library) */}
      <AnimatePresence>
        {player.isDraggingFile && !isWidgetMode && (
          <motion.div
            className="global-drop-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.22 }}
          >
            <SketchPanel
              shape="card"
              elevation="raised"
              className="global-drop-card"
              contentClassName="global-drop-card-inner"
            >
              <span>松手立即播放</span>
            </SketchPanel>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default App;
