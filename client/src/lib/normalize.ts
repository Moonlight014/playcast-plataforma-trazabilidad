export const collapseStripLeading = (s: string) => {
  if (!s) return s;
  //elimina espacios iniciales y colapsa espacios internos a uno solo
  return s.replace(/^\s+/, '').replace(/\s+/g, ' ');
};

export const trimAndCollapse = (s: string) => {
  if (!s) return s;
  return s.trim().replace(/\s+/g, ' ');
};
