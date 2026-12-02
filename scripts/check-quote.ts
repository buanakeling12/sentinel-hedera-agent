// One-off check: live router quote via the project's own swap module.
import { quoteBuySauce } from '../src/swap.ts';

const q = await quoteBuySauce(10);
console.log(JSON.stringify(q, null, 2));
