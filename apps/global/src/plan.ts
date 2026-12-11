// 無料の形（サーバーなし）か。config/plan.json の server。見本版はサーバーの代わりの部品があるので、いつも true
import plan from "../config/plan.json";
export const SERVER: boolean = __DEMO__ || plan.server;
