// Two gateways, two styles:
// - Razorpay: a fast in-page Checkout popup (frontend-only, uses the PUBLIC key id).
//   No page leaves the SPA — resolves on a confirmed payment.
// - Cashfree: phonepetest-style redirect to a PHP endpoint (secret stays server-side)
//   that forwards to the hosted page; confirmed on return at /thank-you.
//
// The SPA runs on Vercel and the Cashfree PHP backend runs on Hostinger (separate
// origin), so PHP_BASE must be the absolute Hostinger origin. Set VITE_PHP_BASE_URL
// in the Vercel project env, e.g. "https://your-site.hostingersite.com".

// The one switch: which gateway is active. Set in cart-teeee-main/.env.
export const PAYMENT_PROVIDER = import.meta.env.VITE_PAYMENT_PROVIDER || "razorpay";

// Absolute origin of the PHP payment backend (no trailing slash). Cashfree only.
export const PHP_BASE = (import.meta.env.VITE_PHP_BASE_URL || "").replace(/\/+$/, "");

// Confirm the real Cashfree outcome on return (called from /thank-you).
// Returns { status } where "PAID" means success.
export async function fetchCashfreeStatus(orderId) {
  const res = await fetch(
    `${PHP_BASE}/order_status.php?order_id=${encodeURIComponent(orderId)}`
  );
  if (!res.ok) throw new Error("Could not verify payment status");
  return res.json();
}

// Load an external script once and resolve when it's ready.
function loadScript(src) {
  return new Promise((resolve, reject) => {
    if (document.querySelector(`script[src="${src}"]`)) return resolve();
    const script = document.createElement("script");
    script.src = src;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error(`Failed to load ${src}`));
    document.body.appendChild(script);
  });
}

// Razorpay — fast in-page popup, backed by PHP (like Cashfree, but no redirect).
// 1) the PHP backend creates a real Razorpay order (secret stays server-side),
// 2) the popup opens in-page with that order_id,
// 3) the PHP backend verifies the payment signature before we treat it as paid.
// Resolves on a verified payment; rejects on cancel/failure.
async function payWithRazorpay({ amount, customer }) {
  await loadScript("https://checkout.razorpay.com/v1/checkout.js");

  // 1. Create the order on the server and get its id + authoritative amount.
  const params = new URLSearchParams({
    amount,
    name: customer?.name || "",
    phone: customer?.phone || "",
  });
  const res = await fetch(`${PHP_BASE}/razorpay_create_order.php?${params.toString()}`);
  const order = await res.json().catch(() => ({}));
  if (!res.ok || !order.orderId) {
    throw new Error(order.message || "Could not start payment");
  }

  // 2. Open the in-page popup bound to that order.
  return new Promise((resolve, reject) => {
    const rzp = new window.Razorpay({
      key: import.meta.env.VITE_RAZORPAY_KEY_ID,
      order_id: order.orderId,
      amount: order.amount, // paise, from the server
      currency: "INR",
      name: "Flipcart",
      description: "Order payment",
      prefill: {
        name: customer?.name || "",
        contact: customer?.phone || "",
      },
      theme: { color: "#2874f0" },
      // 3. Verify the signature server-side before resolving.
      handler: async (resp) => {
        try {
          const vp = new URLSearchParams({
            order_id: resp.razorpay_order_id,
            payment_id: resp.razorpay_payment_id,
            signature: resp.razorpay_signature,
          });
          const vr = await fetch(`${PHP_BASE}/razorpay_verify.php?${vp.toString()}`);
          const v = await vr.json().catch(() => ({}));
          if (v.valid) resolve();
          else reject(new Error("Payment verification failed"));
        } catch {
          reject(new Error("Payment verification failed"));
        }
      },
      modal: { ondismiss: () => reject(new Error("Payment cancelled")) },
    });

    rzp.on("payment.failed", (resp) =>
      reject(new Error(resp?.error?.description || "Payment failed"))
    );
    rzp.open();
  });
}

// Cashfree — redirect to the PHP endpoint that creates the order server-side and
// forwards the browser to the hosted page. Leaves the SPA, so the returned promise
// stays pending until the navigation happens.
function payWithCashfree({ amount, customer }) {
  const params = new URLSearchParams({
    amount,
    name: customer?.name || "",
    phone: customer?.phone || "",
  });
  window.location.href = `${PHP_BASE}/payment_cashfree.php?${params.toString()}`;
  return new Promise(() => {});
}

/**
 * Start checkout with whichever gateway is configured (VITE_PAYMENT_PROVIDER).
 * Razorpay resolves in-page on a confirmed payment (then OrderSummary navigates to
 * /thank-you). Cashfree redirects away and is confirmed on return at /thank-you.
 */
export async function startCheckout({ amount, customer }) {
  if (PAYMENT_PROVIDER === "cashfree") {
    return payWithCashfree({ amount, customer });
  }
  return payWithRazorpay({ amount, customer });
}
