/**
 * True when the boot script in `<head>` has already stamped the classic
 * design on the page, which it does before any module runs. Lets a page start
 * fetching the classic view's code (lazily loaded: most visitors are on the
 * new design) while React is still hydrating, instead of once the design has
 * been read. False on the server.
 */
export function bootedClassic(): boolean {
  return (
    typeof document !== "undefined" &&
    document.documentElement.dataset.design === "classic"
  );
}
