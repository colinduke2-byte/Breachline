/**
 * P7-50 Phaser enum values the FX renderers need, as plain numbers, so these modules only import
 * Phaser's TYPES (a value import pulls `window` into the Node unit tests). Phaser 4.2:
 * `Phaser.BlendModes.NORMAL/ADD` and `Phaser.TintModes.MULTIPLY/FILL`.
 */
export const BLEND_NORMAL = 0;
export const BLEND_ADD = 1;
export const TINT_MULTIPLY = 0;
export const TINT_FILL = 1;
