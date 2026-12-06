// Keep closure math outside UI components; validate against the existing business rule.
export function calculateClosure(delivered,todayDispatch){const total=Number(todayDispatch)||0;return total>0?(Number(delivered||0)/total)*100:0;}
