import type { ComponentType } from "react";

/** Fits both these icons and lucide ones, so a card list can take either. */
export type IconType = ComponentType<{ size?: number | string; className?: string }>;

/**
 * Colour icons from Icons8 (style "fluent", ids in icons8.json) for the larger tiles. Buttons and
 * menus stay on lucide, which follows the text colour. Always decorative: the text beside it is the label.
 * shortcut: 96px PNGs, so keep them at 48px or smaller; switch to SVG if the Icons8 plan gets it.
 */
const icon = (file: string): IconType =>
  function Icons8Icon({ size = 24, className }) {
    // About 4 KB each and shown near full size, so next/image would only add a resize request.
    // ?v=1: /assets is cached for a year, 404s included. Change it when a picture changes.
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={`/assets/icons8/${file}.png?v=1`} alt="" width={size} height={size} loading="lazy" decoding="async" className={className} />;
  };

export const BallotIcon = icon("ballot");
export const BarChartIcon = icon("bar-chart");
export const BellIcon = icon("notification");
export const BookIcon = icon("book");
export const BoxIcon = icon("box");
export const BrainIcon = icon("brain");
export const BriefcaseIcon = icon("briefcase");
export const BroomIcon = icon("broom");
export const CalculatorIcon = icon("calculator");
export const CalendarIcon = icon("calendar");
export const CarIcon = icon("car");
export const CertificateIcon = icon("certificate");
export const ChatIcon = icon("chat");
export const ChecklistIcon = icon("checklist");
export const ChefHatIcon = icon("chef-hat");
export const ClockIcon = icon("clock");
export const CodeIcon = icon("source-code");
export const ComputerIcon = icon("workstation");
export const CrownIcon = icon("crown");
export const GlobeIcon = icon("globe-asia");
export const GoalIcon = icon("goal");
export const GraduationCapIcon = icon("graduation-cap");
export const GrowthIcon = icon("positive-dynamic");
export const HandshakeIcon = icon("handshake");
export const HandshakeHeartIcon = icon("handshake-heart");
export const HeadsetIcon = icon("headset");
export const HeartIcon = icon("heart");
export const IdeaIcon = icon("idea");
export const JewelryIcon = icon("jewelry");
export const LaptopIcon = icon("laptop");
export const LawIcon = icon("scales");
export const LayersIcon = icon("layers");
export const LeafIcon = icon("leaf");
export const MegaphoneIcon = icon("commercial");
export const OfficeIcon = icon("organization");
export const PaletteIcon = icon("paint-palette");
export const PeopleIcon = icon("people");
export const RealEstateIcon = icon("real-estate");
export const ReplaceIcon = icon("replace");
export const ReportIcon = icon("combo-chart");
export const ResumeIcon = icon("resume");
export const RocketIcon = icon("rocket");
export const SearchIcon = icon("search");
export const SecurityCameraIcon = icon("bullet-camera");
export const ShieldIcon = icon("security-checked");
export const ShirtIcon = icon("polo-shirt");
export const SofaIcon = icon("sofa");
export const SpeedIcon = icon("speed");
export const StarIcon = icon("star");
export const TaskListIcon = icon("to-do");
export const ThumbUpIcon = icon("thumb-up");
export const TrophyIcon = icon("trophy");
export const UniversityIcon = icon("university");
export const VideoIcon = icon("video-call");
export const WalletIcon = icon("wallet");
