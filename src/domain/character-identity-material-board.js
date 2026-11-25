// This profile declares appearance coverage, never a pose or body-state authority.
export const IDENTITY_MATERIAL_PROFILE = 'character_identity_material_board_v1';
export const IDENTITY_MATERIAL_CONTROLS = Object.freeze([
  'identity', 'facial_appearance', 'hair', 'visible_wardrobe', 'surface_texture'
]);
export const IDENTITY_MATERIAL_FORBIDDEN = Object.freeze([
  'pose', 'body shape', 'body proportions', 'body state', 'scene', 'camera', 'lighting',
  'reference-board layout', 'story action', 'product appearance', 'unseen body or wardrobe details'
]);
export const IDENTITY_MATERIAL_RESPONSIBILITY = 'one character identity, facial appearance, hair, visible wardrobe and surface texture only; eight-region material board without pose or body-state authority';
export const IDENTITY_MATERIAL_CHECKS = Object.freeze([
  'single_identity', 'declared_layout_eight_regions', 'cross_panel_identity_consistency',
  'front_back_wardrobe_consistency', 'headshot_and_material_details_legible',
  'natural_eye_focus', 'natural_skin_hair_fabric_texture', 'no_plastic_oil_uniform_noise',
  'no_extra_identity_text_watermark', 'identity_material_only_no_posture_authority'
]);

export function assertIdentityMaterialManifestRole(item) {
  if (item.type !== IDENTITY_MATERIAL_PROFILE) return;
  if (item.mediaKind !== 'image' || item.responsibility !== IDENTITY_MATERIAL_RESPONSIBILITY
    || IDENTITY_MATERIAL_FORBIDDEN.some(role => !item.mustNotControl?.includes(role))) {
    throw new Error(`identity-material input ${item.id} must retain appearance-only authority`);
  }
}
