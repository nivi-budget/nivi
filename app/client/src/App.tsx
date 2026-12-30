import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { api } from "./api";
import { DataProvider } from "./data";
import { readDemoHousehold } from "./demo-household";
import { isExampleAccount } from "./exampleplan";
import { keepStart } from "./keep";
import { applyLook, NavProvider, Shell, savedLook, useNav } from "./nav";
import { AccountPage } from "./screens/AccountPage";
import { Accounts } from "./screens/Accounts";
import { Annual } from "./screens/Annual";
import { Bills } from "./screens/Bills";
import { Budget } from "./screens/Budget";
import { CategoryPage } from "./screens/CategoryPage";
import { CloseMonth } from "./screens/CloseMonth";
import { CountrySetupPage } from "./screens/CountrySetup";
import { GoalPage } from "./screens/GoalPage";
import { Goals } from "./screens/Goals";
import { GoogleSheet } from "./screens/GoogleSheet";
import { Home } from "./screens/Home";
import { HowGoalsWork } from "./screens/HowGoalsWork";
import { ImportPage } from "./screens/ImportPage";
import { Income } from "./screens/Income";
import { MerchantPage } from "./screens/MerchantPage";
import { OwedPage } from "./screens/OwedPage";
import { Planner } from "./screens/Planner";
import { Reports } from "./screens/Reports";
import { Review } from "./screens/Review";
import { Settings } from "./screens/Settings";
import { FirstRun, SetupScreen } from "./screens/Setup";
import { TransactionPage } from "./screens/TransactionPage";
import { Transactions } from "./screens/Transactions";
import { WeeklyCheckin } from "./screens/WeeklyCheckin";
import { Skeleton, ToastProvider } from "./ui";

function Router() {
  const { route } = useNav();
  switch (route.page) {
    case "home":
      return <Home />;
    case "budget":
      return <Budget />;
    case "transactions":
      return <Transactions />;
    case "goals":
      return <Goals />;
    case "accounts":
      return <Accounts />;
    case "review":
      return <Review />;
    case "bills":
      return <Bills />;
    case "reports":
      return <Reports initialTab={route.tab} />;
    case "close-month":
      return <CloseMonth />;
    case "sheet":
      return <GoogleSheet />;
    case "checkin":
      return <WeeklyCheckin />;
    case "annual":
      return <Annual />;
    case "owed":
      return <OwedPage />;
    case "income":
      return <Income setup={route.setup} />;
    case "planner":
      return <Planner tab={route.tab} year={route.year} />;
    case "country-setup":
      return <CountrySetupPage />;
    case "how-goals-work":
      return <HowGoalsWork />;
    case "category":
      return <CategoryPage id={route.id} month={route.month} />;
    case "transaction":
      return <TransactionPage id={route.id} />;
    case "merchant":
      return <MerchantPage name={route.name} month={route.month} />;
    case "goal":
      return <GoalPage id={route.id} />;
    case "account":
      return <AccountPage id={route.id} />;
    case "import":
      return <ImportPage />;
    case "settings":
      return <Settings section={route.section} />;
    default:
      return <Home />;
  }
}

function ShellWithBadge() {
  const dataQ = useQuery({ queryKey: ["data"], queryFn: () => api.getData({ household: readDemoHousehold() }) });
  const { route } = useNav();
  // Loaded again in the middle of the setup: stay on that page.
  const [firstRunDone, setFirstRunDone] = useState(route.page !== "home");
  const reviewCount = dataQ.data?.reviewItems.filter((r) => r.status === "open").length ?? 0;
  const inFirstRun =
    !!dataQ.data &&
    dataQ.data.transactions.length === 0 &&
    dataQ.data.accounts.every(isExampleAccount) &&
    dataQ.data.settings.setup_done !== "yes" &&
    !firstRunDone;
  // Home starts at its top, not where the setup page was left: also when the
  // sample data ends the setup by itself.
  const wasInFirstRun = useRef(inFirstRun);
  useEffect(() => {
    if (wasInFirstRun.current && !inFirstRun) scrollTo(0, 0);
    wasInFirstRun.current = inFirstRun;
  }, [inFirstRun]);
  if (inFirstRun)
    return (
      <FirstRun
        onDone={() => {
          setFirstRunDone(true);
          // Kept with the budget: nothing in the browser lasts inside Muse.
          void api.saveSetting({ key: "setup_done", value: "yes" }).catch(() => undefined);
        }}
      />
    );
  return (
    // C134/C136: the Planner uses the full width and asks the sidebar
    // to start folded (a stored choice still wins — layout.ts).
    <Shell reviewCount={reviewCount} startFolded={route.page === "planner"}>
      <Router />
    </Shell>
  );
}

export function App() {
  const bootQ = useQuery({ queryKey: ["bootstrap"], queryFn: () => api.getBootstrap({}) });

  if (bootQ.isPending) {
    return (
      <div className="mx-auto w-full max-w-2xl px-5">
        <Skeleton />
      </div>
    );
  }
  if (bootQ.isError || !bootQ.data) {
    return (
      <div className="mx-auto w-full max-w-2xl px-5 pt-10">
        <h1 className="text-2xl font-bold">The budget didn't load.</h1>
        <p className="mt-2 text-[var(--ink-2)]">Check your connection, then try again.</p>
        <button
          type="button"
          className="mt-4 min-h-11 rounded-lg bg-[var(--acc)] px-5 font-semibold text-white"
          onClick={() => void bootQ.refetch()}
        >
          Try again
        </button>
      </div>
    );
  }
  if (!bootQ.data.configured) {
    return (
      <ToastProvider>
        <SetupScreen />
      </ToastProvider>
    );
  }
  keepStart(bootQ.data.view, (view) => api.saveView({ view }));
  applyLook(savedLook());
  return (
    <ToastProvider>
      <NavProvider>
        <DataProvider>
          <ShellWithBadge />
        </DataProvider>
      </NavProvider>
    </ToastProvider>
  );
}
