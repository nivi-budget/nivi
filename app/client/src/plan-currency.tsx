// The plan and the household's currency belong together. Changing the currency
// takes the plan along; a plan from before that has one button here.
import { mainCurrencyOf, planCurrencyLeft } from "./adapter";
import { api } from "./api";
import { currencyName } from "./currency";
import { useAct, useData } from "./data";
import { patchPlanCurrency } from "./optimistic";

/** Everything planned in one currency, worth the same in another at today's rate. */
export async function planInMain(act: ReturnType<typeof useAct>, from: string, to: string, moves = false, categoryId = "") {
  // The rate of a currency that is new here has to be fetched first.
  await act(() => api.refreshFxRates({ also: to }), { optimistic: (d) => d });
  return act(() => api.planInCurrency({ from, to, moves, categoryId }), {
    undoToast: categoryId ? `The amounts are in ${to} now.` : `Your plan is in ${to} now, at today's rate.`,
    optimistic: (d) => patchPlanCurrency(d, { from, to, moves, categoryId }),
    failText: `Changing the plan to ${to}`,
  });
}

export function PlanCurrencyNotice() {
  const data = useData();
  const act = useAct();
  const main = mainCurrencyOf(data);
  const from = planCurrencyLeft(data);
  if (from === "" || data.settings.plan_currency_kept === `${from} ${main}`) return null;
  const button = "t-label min-h-11 px-2 text-primary hover:underline";
  return (
    <div
      role="status"
      className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-control border border-outline-variant bg-surface px-4 py-3"
    >
      <p className="t-body min-w-0 flex-1 basis-64 text-on-surface">
        This plan was made in {currencyName(from)} ({from}), so its amounts move with the exchange rate. Change them to {currencyName(main)}{" "}
        ({main}) at today's rate?
      </p>
      <span className="flex flex-wrap gap-2">
        <button type="button" className={button} onClick={() => void planInMain(act, from, main)}>
          Change to {main}
        </button>
        <button
          type="button"
          className={button}
          onClick={() => void act(() => api.saveSetting({ key: "plan_currency_kept", value: `${from} ${main}` }))}
        >
          Keep {from}
        </button>
      </span>
    </div>
  );
}
