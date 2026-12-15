import { type DragEvent, type WheelEvent } from "react";
import { AnimatePresence, motion } from "motion/react";
import { LiquidGlassDefs } from "@/design-system/LiquidGlassDefs";
import { LiquidGlass } from "@/design-system/LiquidGlass";
import { usePlayerController } from "@/core/usePlayerController";
import { TopBar } from "@/components/hud/TopBar";
import { ControlIsland } from "@/components/hud/ControlIsland";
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
    const file = e.dataTransfer?.files?.[0];
    if (file) {
      player.openBrowserFile(file);
    }
  };

  const handleWheel = (e: WheelEvent<HTMLDivElement>) => {
    if (!player.media) return;
    if ((e.target as HTMLElement).closest(".control-island")) return;
    const delta = e.deltaY < 0 ? 0.05 : -0.05;
    player.setVolume(player.volume + delta);
  };

  return (
    <div
      className="oublier-shell"
      onMouseMove={player.wakeHud}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      onWheel={handleWheel}
    >
      {/* Global procedural optical refraction filter definitions */}
      <LiquidGlassDefs />

      {/* Frameless Floating Top Bar */}
      <TopBar
        visible={player.stage !== "cinema" || player.hudVisible}
        stage={player.stage}
        media={player.media}
        isMaximized={player.isMaximized}
        isPinned={player.isPinned}
        onBack={() => void player.returnToSanctuary()}
        onOpenFile={() => void player.openFilePicker()}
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
              isDraggingFile={player.isDraggingFile}
              errorMessage={player.errorMessage}
              onOpenFile={() => void player.openFilePicker()}
            />
          )}

          {player.stage === "cinema" && player.media && (
            <CinemaStage
              key={`cinema-${player.media.id}`}
              media={player.media}
              isLoading={player.isLoading}
              errorMessage={player.errorMessage}
              hudVisible={player.hudVisible}
              centerPulse={player.centerPulse}
              bindMediaElement={player.bindMediaElement}
              onTogglePlay={player.togglePlay}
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
              onTogglePlay={() => player.togglePlay(false)}
              onOpenFile={() => void player.openFilePicker()}
            />
          )}
        </AnimatePresence>
      </main>

      {/* Unified Floating Liquid Glass Control Island (shared by Cinema & Soundscape) */}
      <AnimatePresence>
        {player.media && (
          <ControlIsland
            visible={player.stage !== "cinema" || player.hudVisible}
            stage={player.stage}
            isPlaying={player.isPlaying}
            currentTime={player.currentTime}
            duration={player.duration}
            buffered={player.buffered}
            volume={player.volume}
            muted={player.muted}
            playbackRate={player.playbackRate}
            loop={player.loop}
            isFullscreen={player.isFullscreen}
            onTogglePlay={() => player.togglePlay(false)}
            onSeekTo={player.seekTo}
            onSeekBy={player.seekBy}
            onVolumeChange={(v) => player.setVolume(v, true)}
            onToggleMute={player.toggleMute}
            onCycleRate={player.cyclePlaybackRate}
            onToggleLoop={player.toggleLoop}
            onToggleFullscreen={() => void player.toggleFullscreen()}
            onOpenFile={() => void player.openFilePicker()}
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
              <span>松手切换为新的视频或音频</span>
            </LiquidGlass>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
export default App;
