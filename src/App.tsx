import { type DragEvent, type WheelEvent } from "react";
import { AnimatePresence, motion } from "motion/react";
import { LiquidGlassDefs } from "@/design-system/LiquidGlassDefs";
import { LiquidGlass } from "@/design-system/LiquidGlass";
import { usePlayerController } from "@/core/usePlayerController";
import { TopBar } from "@/components/hud/TopBar";
import { ControlIsland } from "@/components/hud/ControlIsland";
import { PlaylistDrawer } from "@/components/hud/PlaylistDrawer";
import { ToastPill } from "@/components/hud/ToastPill";
import { SanctuaryStage } from "@/stages/SanctuaryStage";
import { CinemaStage } from "@/stages/CinemaStage";
import { SoundscapeStage } from "@/stages/SoundscapeStage";
import "./app.css";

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
    if (!player.media) return;
    const target = e.target as HTMLElement;
    if (target.closest(".control-island") || target.closest(".playlist-drawer")) {
      return;
    }
    const delta = e.deltaY < 0 ? 0.05 : -0.05;
    player.setVolume(player.volume + delta);
  };

  const shellTheme =
    player.stage === "sanctuary"
      ? "frost"
      : player.stage === "soundscape"
        ? "soundscape"
        : "cinema";

  const isWindowExpanded = player.isMaximized || player.isFullscreen;

  return (
    <div
      className="oublier-shell"
      data-theme={shellTheme}
      data-palette={player.sketchTheme}
      data-expanded={isWindowExpanded ? "true" : "false"}
      onMouseMove={player.wakeHud}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      onWheel={handleWheel}
    >
      {/* Precision Apple rounded chamfered glass bevel framing the window */}
      <div className="window-chamfer-frame" aria-hidden="true" />

      {/* Global procedural optical refraction filter definitions */}
      <LiquidGlassDefs />

      {/* Frameless Floating Top Bar */}
      <TopBar
        visible={player.stage !== "cinema" || player.hudVisible}
        stage={player.stage}
        media={player.media}
        playlistIndex={player.activeIndex}
        playlistCount={player.playlist.length}
        isMaximized={player.isMaximized}
        isFullscreen={player.isFullscreen}
        isPinned={player.isPinned}
        onBack={() => void player.returnToSanctuary()}
        onOpenFile={() => void player.openFilePicker()}
        onTogglePlaylist={player.togglePlaylistDrawer}
        onTogglePin={() => void player.togglePin()}
        onMinimize={player.handleMinimize}
        onToggleMaximize={() => void player.handleToggleMaximize()}
        onClose={player.handleClose}
        onHoverChange={player.setHudHovered}
      />

      {/* Fleeting Liquid Glass HUD feedback pill */}
      <ToastPill toast={player.toast} />

      {/* Three Adaptive Stages */}
      <main className="stage-viewport">
        <AnimatePresence mode="wait">
          {player.stage === "sanctuary" && (
            <SanctuaryStage
              key="sanctuary"
              theme={player.sketchTheme}
              onThemeChange={player.setSketchTheme}
              isDraggingFile={player.isDraggingFile}
              errorMessage={player.errorMessage}
              onOpenFile={(filter) => void player.openFilePicker(filter)}
            />
          )}

          {player.stage === "cinema" && player.media && (
            <CinemaStage
              key={`cinema-${player.media.id}`}
              media={player.media}
              theme={player.sketchTheme}
              isLoading={player.isLoading}
              errorMessage={player.errorMessage}
              hudVisible={player.hudVisible}
              centerPulse={player.centerPulse}
              bindMediaElement={player.bindMediaElement}
              onTogglePlay={(withPulse) => {
                if (player.playlistOpen) {
                  player.closePlaylistDrawer();
                  return;
                }
                player.togglePlay(withPulse);
              }}
              onToggleFullscreen={() => void player.toggleFullscreen()}
              onOpenFile={() => void player.openFilePicker()}
            />
          )}

          {player.stage === "soundscape" && player.media && (
            <SoundscapeStage
              key={`soundscape-${player.media.id}`}
              media={player.media}
              isPlaying={player.isPlaying}
              errorMessage={player.errorMessage}
              bindMediaElement={player.bindMediaElement}
              onTogglePlay={() => {
                if (player.playlistOpen) {
                  player.closePlaylistDrawer();
                  return;
                }
                player.togglePlay(false);
              }}
              onOpenFile={() => void player.openFilePicker()}
            />
          )}
        </AnimatePresence>
      </main>

      {/* Floating Right-Edge Liquid Glass Playlist Drawer */}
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

      {/* Unified Floating Liquid Glass Control Island (shared by Cinema & Soundscape) */}
      <AnimatePresence>
        {player.media && (
          <ControlIsland
            visible={player.stage !== "cinema" || player.hudVisible}
            stage={player.stage}
            theme={player.sketchTheme}
            isPlaying={player.isPlaying}
            currentTime={player.currentTime}
            duration={player.duration}
            buffered={player.buffered}
            volume={player.volume}
            muted={player.muted}
            playbackRate={player.playbackRate}
            playMode={player.playMode}
            playlistCount={player.playlist.length}
            playlistOpen={player.playlistOpen}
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
            onToggleFullscreen={() => void player.toggleFullscreen()}
            onHoverChange={player.setHudHovered}
          />
        )}
      </AnimatePresence>

      {/* Active drag overlay when media is already playing */}
      <AnimatePresence>
        {player.isDraggingFile && player.media && (
          <motion.div
            className="global-drop-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.22 }}
          >
            <LiquidGlass
              refract="deep"
              variant="luminous"
              radius={28}
              interactive={false}
              className="global-drop-card"
              contentClassName="global-drop-card-inner"
            >
              <span>松手切换播放</span>
            </LiquidGlass>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default App;
