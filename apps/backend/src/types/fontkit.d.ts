declare module 'fontkit' {
  const fontkit: {
    open: (path: string) => Promise<{ characterSet?: number[] }>;
    openSync: (path: string) => { characterSet?: number[] };
  };
  export default fontkit;
}
