import React from 'react';
import SfIcon from './SfIcon.jsx';

// SF Symbol asset names. The callers keep the old component-shaped API while
// all glyphs come from local macOS exports.
export const Activity = 'activity';
export const ArrowDown = 'arrow-down';
export const ArrowUp = 'arrow-up';
export const BookOpen = 'book';
export const BrainCircuit = 'brain';
export const Check = 'check';
export const ChevronDown = 'chevron-down';
export const ChevronLeft = 'chevron-left';
export const ChevronRight = 'chevron-right';
export const ChevronUp = 'chevron-up';
export const CircleDot = 'circle-dot';
export const Clock3 = 'clock';
export const Code2 = 'code';
export const Command = 'command';
export const Copy = 'copy';
export const Cpu = 'cpu';
export const Crosshair = 'scope';
export const Eye = 'eye';
export const EyeOff = 'eye-slash';
export const FileText = 'file-text';
export const FlaskConical = 'flask';
export const FolderOpen = 'folder';
export const HeartPulse = 'heart';
export const KeyRound = 'key';
export const Layers3 = 'layers';
export const MessageSquare = 'message';
export const MoreHorizontal = 'ellipsis';
export const PanelLeftClose = 'sidebar-left';
export const PanelRightClose = 'sidebar-right';
export const Paperclip = 'paperclip';
export const Pencil = 'pencil';
export const Play = 'play';
export const PlugZap = 'plug';
export const Plus = 'plus';
export const RefreshCw = 'refresh';
export const Safari = 'safari';
export const Search = 'search';
export const Server = 'server';
export const Settings2 = 'settings';
export const ShieldCheck = 'shield';
export const Sparkles = 'sparkles';
export const Square = 'stop';
export const Target = 'target';
export const Terminal = 'terminal';
export const Trash2 = 'trash';
export const Trophy = 'trophy';
export const WandSparkles = 'wand';
export const Wifi = 'wifi';
export const WifiOff = 'wifi-off';
export const X = 'xmark';
export const Zap = 'bolt';
export const Gauge = 'gauge';

export function Ico({ as: name = 'sparkles', size = 'sm', color = 'inherit', ...props }) {
  return <SfIcon name={name} size={size} color={color} {...props} />;
}
