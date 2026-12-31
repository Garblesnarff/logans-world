// The hut kit publishes types for its runtime only. This covers its table of numbers.
declare module "*hut/layout.js" {
  const layout: typeof import("../../../assets/environments/hut/hut").layout;
  export default layout;
}
