import '@testing-library/jest-dom';

// jsdom 没有实现 matchMedia，而 antd 的 Pagination / Grid 等组件会用到它。
// 提供一个最小实现：始终按当前 window.innerWidth 与查询里的断点比较，
// 这样测试里改动 innerWidth 后重新渲染即可拿到对应的响应式结果。
if (!window.matchMedia) {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    configurable: true,
    value: (query: string) => {
      const minWidth = /min-width:\s*(\d+)px/.exec(query);
      const maxWidth = /max-width:\s*(\d+)px/.exec(query);
      const matches = () => {
        const w = window.innerWidth;
        if (minWidth && w < Number(minWidth[1])) return false;
        if (maxWidth && w > Number(maxWidth[1])) return false;
        return true;
      };
      const listeners = new Set<() => void>();
      return {
        media: query,
        get matches() { return matches(); },
        onchange: null,
        addListener: (cb: () => void) => { listeners.add(cb); },
        removeListener: (cb: () => void) => { listeners.delete(cb); },
        addEventListener: (_: string, cb: () => void) => { listeners.add(cb); },
        removeEventListener: (_: string, cb: () => void) => { listeners.delete(cb); },
        dispatchEvent: () => false,
      };
    },
  });
}

// jsdom 没有实现 scrollIntoView，而表格高亮定位会用到它
if (!Element.prototype.scrollIntoView) {
  Element.prototype.scrollIntoView = () => {};
}
