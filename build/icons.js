// The icons to choose from: Lucide's drawings and search words, without the arrows, text tools and "-plus"/"-off" variants
// that are meant for buttons. Made at build time; the popup loads it only when a workspace is edited.
import nodes from 'lucide-static/icon-nodes.json' with { type: 'json' };
import tags from 'lucide-static/tags.json' with { type: 'json' };

const BUTTONS = /^(a-|align|arrow|chevron|text|move|panel|layout|square-|circle-|corner|table|columns|rows|list$|list-(collapse|end|start|filter|indent|restart|tree)|separator|fold-|unfold|heading|grid-|stretch|between|mouse-pointer|scan|bring|send-to|flip-|rotate|undo|redo|zoom|case-|baseline|bold$|italic$|underline$|strikethrough|subscript|superscript|pilcrow|remove-|menu$|ellipsis|grip|loader|plus$|minus$|x$|check$|equal|slash$|divide|hash$|ampersand|decimals|spline|toggle|log-|import$|download|upload|fullscreen|maximize|minimize|expand|shrink|regex|whole-word|spell|space$|cursor|combine$|group$|ungroup|diff$|git-)/;
const VARIANT = /-(plus|minus|x|off|check|check-big|dashed|up|down|left|right|up-down|left-right|alert|warning|question-mark|exclamation-point|slash|cog|search|pen|pencil|clock|ban|ellipsis|output|input|symlink)(-\d+)?$/;
const KEEP = ['git-branch', 'notebook-pen', 'list-checks', 'clipboard-pen', 'folder-search', 'ticket-check', 'book-search'];

/** {name: [drawing, 'search words']} */
export const iconSet = () => Object.fromEntries(Object.keys(nodes)
  .filter((n) => KEEP.includes(n) || !(BUTTONS.test(n) || VARIANT.test(n)))
  .map((n) => [n, [nodes[n], [n.replaceAll('-', ' '), ...(tags[n] || [])].join(' ').toLowerCase()]]));
