if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  const { configure } = await import('@testing-library/dom');
  configure({ asyncUtilTimeout: 4000 });
}
