import { MockupAdjustment, MockupScenePreset } from '../types/studio';
import mockup01 from '../assets/images/mockup_01_hands_clean_1797565829768.jpg';
import mockup02 from '../assets/images/mockup_02_scandi_sofa_1797565831034.jpg';
import mockup03 from '../assets/images/mockup_03_home_cinema_1797565829933.jpg';
import mockup04 from '../assets/images/mockup_04_gallery_white_1797565831680.jpg';
import mockup05 from '../assets/images/mockup_05_wood_ledge_1797565831207.jpg';
import mockup06 from '../assets/images/mockup_06_bedroom_walnut_1797565867349.jpg';
import mockup07 from '../assets/images/mockup_07_flatlay_oak_1797565867340.jpg';
import mockup08 from '../assets/images/mockup_08_loft_brick_1797565866782.jpg';
import mockup09 from '../assets/images/mockup_09_travertine_console_1797565867189.jpg';
import mockup10 from '../assets/images/mockup_10_cinema_desk_1797565870133.jpg';

export const MOCKUP_OUTPUT_WIDTH = 2000;
export const MOCKUP_OUTPUT_HEIGHT = 2500;

export const DEFAULT_MOCKUP_ADJUSTMENT: MockupAdjustment = {
  offsetX: 0,
  offsetY: 0,
  scale: 1,
  rotationDeg: 0,
  fitMode: 'contain',
  matPaddingPct: 0,
  matColor: '#F6F4EF',
  paperBlend: 0.14,
  overlayText: '',
  overlayColor: '#FFFFFF',
  overlayBgColor: '#141416',
  overlayFontSize: 44,
  overlayX: 18,
  overlayY: 86,
  showOverlay: false,
};

export const MOCKUP_SCENES: MockupScenePreset[] = [
  {
    id: 'mockup-hands-clean',
    number: 1,
    title: 'Lifestyle Hands (Custom Photo)',
    subtitle: 'Cleaned original photo — yellow labels removed, blank poster gripped cleanly',
    imageSrc: mockup01,
    category: 'Lifestyle Hands',
    slot: { xPct: 0.2144, yPct: 0.1088, wPct: 0.6352, hPct: 0.7532 },
    foregroundPreserveMode: 'hands-top-corners',
    defaultMatPct: 0,
  },
  {
    id: 'mockup-scandi-sofa',
    number: 2,
    title: 'Sunlit Scandi Living Room',
    subtitle: 'Natural light oak frame above bouclé sofa with diagonal window shadows',
    imageSrc: mockup02,
    category: 'Living Room',
    slot: { xPct: 0.3865, yPct: 0.1835, wPct: 0.3035, hPct: 0.3265 },
    foregroundPreserveMode: 'none',
    defaultMatPct: 0,
  },
  {
    id: 'mockup-home-cinema',
    number: 3,
    title: 'Moody Home Cinema Credenza',
    subtitle: 'Thin matte black metal frame under spotlight above walnut console & brass lamp',
    imageSrc: mockup03,
    category: 'Home Cinema',
    slot: { xPct: 0.304, yPct: 0.217, wPct: 0.392, hPct: 0.414 },
    foregroundPreserveMode: 'none',
    defaultMatPct: 0,
  },
  {
    id: 'mockup-gallery-white',
    number: 4,
    title: 'Minimalist White Art Gallery',
    subtitle: 'Wire-hung white gallery frame over warm oak floor and linen accent stool',
    imageSrc: mockup04,
    category: 'Gallery & Desk',
    slot: { xPct: 0.335, yPct: 0.258, wPct: 0.326, hPct: 0.422 },
    foregroundPreserveMode: 'none',
    defaultMatPct: 0,
  },
  {
    id: 'mockup-walnut-ledge',
    number: 5,
    title: 'Walnut Picture Ledge',
    subtitle: 'Matte black frame resting on walnut ledge with art books and olive stem',
    imageSrc: mockup05,
    category: 'Living Room',
    slot: { xPct: 0.291, yPct: 0.233, wPct: 0.424, hPct: 0.512 },
    foregroundPreserveMode: 'none',
    defaultMatPct: 0,
  },
  {
    id: 'mockup-bedroom-walnut',
    number: 6,
    title: 'Boutique Linen Bedroom',
    subtitle: 'Warm walnut frame centered above upholstered linen headboard',
    imageSrc: mockup06,
    category: 'Living Room',
    slot: { xPct: 0.461, yPct: 0.0885, wPct: 0.318, hPct: 0.351 },
    foregroundPreserveMode: 'none',
    defaultMatPct: 0,
  },
  {
    id: 'mockup-flatlay-oak',
    number: 7,
    title: 'Director Overhead Flat-Lay',
    subtitle: 'Unframed sheet on herringbone oak with espresso cup, brass pen & 35mm canister',
    imageSrc: mockup07,
    category: 'Flat-Lay',
    slot: { xPct: 0.238, yPct: 0.1735, wPct: 0.528, hPct: 0.594 },
    foregroundPreserveMode: 'none',
    defaultMatPct: 0,
  },
  {
    id: 'mockup-loft-brick',
    number: 8,
    title: 'Soho Industrial Brick Loft',
    subtitle: 'Brushed brass frame on charcoal brick wall beside cognac leather armchair',
    imageSrc: mockup08,
    category: 'Home Cinema',
    slot: { xPct: 0.415, yPct: 0.258, wPct: 0.337, hPct: 0.369 },
    foregroundPreserveMode: 'none',
    defaultMatPct: 0,
  },
  {
    id: 'mockup-travertine-console',
    number: 9,
    title: 'Travertine Stone Entryway',
    subtitle: 'Slim oak frame on limewash wall with sculptural stone console & dried branches',
    imageSrc: mockup09,
    category: 'Living Room',
    slot: { xPct: 0.323, yPct: 0.1615, wPct: 0.358, hPct: 0.383 },
    foregroundPreserveMode: 'botanical-bottom-left',
    defaultMatPct: 0,
  },
  {
    id: 'mockup-cinema-desk',
    number: 10,
    title: 'Film Director Home Office',
    subtitle: 'Terracotta plaster wall & gallery frame above mid-century walnut desk',
    imageSrc: mockup10,
    category: 'Gallery & Desk',
    slot: { xPct: 0.326, yPct: 0.107, wPct: 0.347, hPct: 0.405 },
    foregroundPreserveMode: 'none',
    defaultMatPct: 0,
  },
];
