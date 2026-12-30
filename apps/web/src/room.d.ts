// The room kit publishes types for its runtime only. This covers its table of numbers.
declare module "*first-room/layout.js" {
  const layout: import("../../../assets/environments/first-room/first-room").FirstRoomLayout;
  export default layout;
}
