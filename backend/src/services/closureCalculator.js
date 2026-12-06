export function closurePercentage(delivered,todayDispatch){const total=Number(todayDispatch)||0;return total>0?(Number(delivered)||0)/total*100:0;}
