import { lazy, Suspense, useEffect, useState } from "react";
import type { BillingCheckout } from "../../../shared/billing-api";
import { useHost } from "../../host/HostContext";
import { useT } from "../../i18n";
import { Button } from "../controls";
import { usd } from "./quote";

const Checkout = lazy(() => import("./CheckoutDialog").then(({ CheckoutDialog }) => ({ default: CheckoutDialog })));

export function BalanceRecharge({ email }: { email?: string }) {
  const t = useT();
  const inTab = useHost().kind === "web";
  const [balance, setBalance] = useState<number>();
  const [checkout, setCheckout] = useState<BillingCheckout | null>(null);
  const [open, setOpen] = useState(false);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let current = true;
    void window.desktop.billingInfo().then((info) => {
      if (current) setBalance(info?.balance);
    }).catch(() => {});
    void window.desktop.billingCheckout().then((info) => {
      if (current) setCheckout(info);
    }).catch(() => {});
    return () => { current = false; };
  }, [revision]);
  useEffect(() => window.desktop.onEvent((event) => {
    if (event.type === "billing-order" && event.status === "COMPLETED")
      setRevision((value) => value + 1);
  }), []);
  if (balance === undefined) return null;
  return (
    <div className="api-balance">
      <span>{t("Balance")}</span>
      <strong>{usd(balance)}</strong>
      {checkout?.balance && <Button size="regular" onClick={() => setOpen(true)}>{t("Add funds")}</Button>}
      {open && checkout && (
        <Suspense fallback={null}>
          <Checkout
            checkout={checkout}
            purchase={{ funds: true }}
            email={email}
            inTab={inTab}
            onClose={() => setOpen(false)}
            onSettled={() => setRevision((value) => value + 1)}
          />
        </Suspense>
      )}
    </div>
  );
}
