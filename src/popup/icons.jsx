import { useEffect, useState } from 'react';
import {
  Icon, Atom, Bike, BookOpen, Bot, Briefcase, Bug, Calendar, Camera, Car, ChartLine, Clapperboard, Cloud, Code, Coffee, Cpu, Database, Dumbbell,
  FileText, FlaskConical, Folder, Gamepad2, GraduationCap, Hammer, Heart, Home, Landmark, Layers, Leaf, Lightbulb, Mail, Map, MessageCircle,
  Music, Newspaper, Palette, Plane, Printer, Radio, Rocket, Satellite, Server, ShoppingCart, Star, Telescope, Terminal, Users, Utensils, Wallet, Wrench,
} from 'lucide-react';
import { isDrawn } from '../text.js';

// These come with the popup. Any other is looked up in the whole set (build/icons.js) once, and then kept.
const DRAWN = {
  briefcase: Briefcase, home: Home, bot: Bot, code: Code, terminal: Terminal, server: Server, database: Database, cloud: Cloud, cpu: Cpu, bug: Bug,
  telescope: Telescope, satellite: Satellite, radio: Radio, atom: Atom, flask: FlaskConical, chart: ChartLine, rocket: Rocket, lightbulb: Lightbulb,
  book: BookOpen, study: GraduationCap, news: Newspaper, document: FileText, folder: Folder, layers: Layers, mail: Mail, calendar: Calendar,
  chat: MessageCircle, people: Users, wallet: Wallet, bank: Landmark, shopping: ShoppingCart, tools: Wrench, hammer: Hammer, printer: Printer,
  palette: Palette, camera: Camera, film: Clapperboard, music: Music, games: Gamepad2, plane: Plane, map: Map, car: Car, bike: Bike,
  fitness: Dumbbell, food: Utensils, coffee: Coffee, garden: Leaf, heart: Heart, star: Star,
};
export const EMOJI = '💼 🏠 🤖 🧠 💻 🖥️ 🛠️ ⚙️ 🔧 🔬 🔭 📡 🛰️ 🧪 📈 🚀 💡 📚 🎓 📰 📝 📁 🗂️ ✉️ 📅 💬 👥 💰 🏦 🛒 🖨️ 🎨 📷 🎬 🎵 🎮 ✈️ 🗺️ 🚗 🚲 🏋️ 🍽️ ☕ 🌱 ❤️ ⭐ 🐛 🔥'.split(' ');

export const loadIcons = () => import('virtual:icons').then((m) => m.default);
export const Drawing = ({ node, size }) => <Icon iconNode={node.map(([tag, a], key) => [tag, { ...a, key }])} size={size} aria-hidden />;
const box = 'icon:';
const kept = (name) => { try { return JSON.parse(localStorage.getItem(box + name)); } catch { return null; } };
function Other({ name, size }) {
  const [node, setNode] = useState(() => kept(name));
  useEffect(() => {
    if (!node) loadIcons().then((set) => { if (set[name]) { setNode(set[name][0]); localStorage.setItem(box + name, JSON.stringify(set[name][0])); } }).catch(() => {});
  }, []);
  return node ? <Drawing node={node} size={size} /> : <Folder size={size} aria-hidden />;
}

/** A workspace's icon: drawn, emoji, or a plain dot in its colour. */
export function SpaceIcon({ icon, size = 19 }) {
  if (isDrawn(icon)) {
    const I = DRAWN[icon.slice(5)];
    return I ? <I size={size} aria-hidden /> : <Other key={icon} name={icon.slice(5)} size={size} />;
  }
  if (icon) return <span className="emoji" style={{ fontSize: size - 1 }} aria-hidden>{icon}</span>;
  return <i className="dot" style={{ width: size * 0.6, height: size * 0.6 }} />;
}
