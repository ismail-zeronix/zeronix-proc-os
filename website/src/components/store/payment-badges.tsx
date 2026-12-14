"use client";

import { Lock } from "lucide-react";
import { useId } from "react";
import { cn } from "@/lib/utils";
import { useStoreInfo, type Payment } from "@/lib/store-info";

/*
 * "We accept" marks for online payment (owner 2026-12-15). Card payments run on Nomod Hosted Checkout, which takes
 * Visa, Mastercard, Apple Pay and Google Pay (nomod.com/docs/hosted-checkout); Nomod offers no badge or brand kit of its
 * own, so Nomod is named in words. The marks are acceptance marks, shown only while "Pay online now" is switched on in
 * Website › Settings › Store (a merchant that takes these cards may show them). Shapes from Simple Icons (CC0), in the
 * schemes' own colours, each on a white card tile with the same 38:24 shape as the Apple Pay mark.
 */

const VISA = "M9.112 8.262L5.97 15.758H3.92L2.374 9.775c-.094-.368-.175-.503-.461-.658C1.447 8.864.677 8.627 0 8.479l.046-.217h3.3a.904.904 0 01.894.764l.817 4.338 2.018-5.102zm8.033 5.049c.008-1.979-2.736-2.088-2.717-2.972.006-.269.262-.555.822-.628a3.66 3.66 0 011.913.336l.34-1.59a5.207 5.207 0 00-1.814-.333c-1.917 0-3.266 1.02-3.278 2.479-.012 1.079.963 1.68 1.698 2.04.756.367 1.01.603 1.006.931-.005.504-.602.725-1.16.734-.975.015-1.54-.263-1.992-.473l-.351 1.642c.453.208 1.289.39 2.156.398 2.037 0 3.37-1.006 3.377-2.564m5.061 2.447H24l-1.565-7.496h-1.656a.883.883 0 00-.826.55l-2.909 6.946h2.036l.405-1.12h2.488zm-2.163-2.656l1.02-2.815.588 2.815zm-8.16-4.84l-1.603 7.496H8.34l1.605-7.496z";
const APPLE_PAY = "M2.15 4.318a42.16 42.16 0 0 0-.454.003c-.15.005-.303.013-.452.04a1.44 1.44 0 0 0-1.06.772c-.07.138-.114.278-.14.43-.028.148-.037.3-.04.45A10.2 10.2 0 0 0 0 6.222v11.557c0 .07.002.138.003.207.004.15.013.303.04.452.027.15.072.291.142.429a1.436 1.436 0 0 0 .63.63c.138.07.278.115.43.142.148.027.3.036.45.04l.208.003h20.194l.207-.003c.15-.004.303-.013.452-.04.15-.027.291-.071.428-.141a1.432 1.432 0 0 0 .631-.631c.07-.138.115-.278.141-.43.027-.148.036-.3.04-.45.002-.07.003-.138.003-.208l.001-.246V6.221c0-.07-.002-.138-.004-.207a2.995 2.995 0 0 0-.04-.452 1.446 1.446 0 0 0-1.2-1.201 3.022 3.022 0 0 0-.452-.04 10.448 10.448 0 0 0-.453-.003zm0 .512h19.942c.066 0 .131.002.197.003.115.004.25.01.375.032.109.02.2.05.287.094a.927.927 0 0 1 .407.407.997.997 0 0 1 .094.288c.022.123.028.258.031.374.002.065.003.13.003.197v11.552c0 .065 0 .13-.003.196-.003.115-.009.25-.032.375a.927.927 0 0 1-.5.693 1.002 1.002 0 0 1-.286.094 2.598 2.598 0 0 1-.373.032l-.2.003H1.906c-.066 0-.133-.002-.196-.003a2.61 2.61 0 0 1-.375-.032c-.109-.02-.2-.05-.288-.094a.918.918 0 0 1-.406-.407 1.006 1.006 0 0 1-.094-.288 2.531 2.531 0 0 1-.032-.373 9.588 9.588 0 0 1-.002-.197V6.224c0-.065 0-.131.002-.197.004-.114.01-.248.032-.375.02-.108.05-.199.094-.287a.925.925 0 0 1 .407-.406 1.03 1.03 0 0 1 .287-.094c.125-.022.26-.029.375-.032.065-.002.131-.002.196-.003zm4.71 3.7c-.3.016-.668.199-.88.456-.191.22-.36.58-.316.918.338.03.675-.169.888-.418.205-.258.345-.603.308-.955zm2.207.42v5.493h.852v-1.877h1.18c1.078 0 1.835-.739 1.835-1.812 0-1.07-.742-1.805-1.808-1.805zm.852.719h.982c.739 0 1.161.396 1.161 1.089 0 .692-.422 1.092-1.164 1.092h-.979zm-3.154.3c-.45.01-.83.28-1.05.28-.235 0-.593-.264-.981-.257a1.446 1.446 0 0 0-1.23.747c-.527.908-.139 2.255.374 2.995.249.366.549.769.944.754.373-.014.52-.242.973-.242.454 0 .586.242.98.235.41-.007.667-.366.915-.733.286-.417.403-.82.41-.841-.007-.008-.79-.308-.797-1.209-.008-.754.615-1.113.644-1.135-.352-.52-.9-.578-1.09-.593a1.123 1.123 0 0 0-.092-.002zm8.204.397c-.99 0-1.606.533-1.652 1.256h.777c.072-.358.369-.586.845-.586.502 0 .803.266.803.711v.309l-1.097.064c-.951.054-1.488.484-1.488 1.184 0 .72.548 1.207 1.332 1.207.526 0 1.032-.281 1.264-.727h.019v.659h.788v-2.76c0-.803-.62-1.317-1.591-1.317zm1.94.072l1.446 4.009c0 .003-.073.24-.073.247-.125.41-.33.571-.711.571-.069 0-.206 0-.267-.015v.666c.06.011.267.019.335.019.83 0 1.226-.312 1.568-1.283l1.5-4.214h-.868l-1.012 3.259h-.015l-1.013-3.26zm-1.167 2.189v.316c0 .521-.45.917-1.024.917-.442 0-.731-.228-.731-.579 0-.342.278-.56.769-.593z";
const GOOGLE_PAY = "M3.963 7.235A3.963 3.963 0 00.422 9.419a3.963 3.963 0 000 3.559 3.963 3.963 0 003.541 2.184c1.07 0 1.97-.352 2.627-.957.748-.69 1.18-1.71 1.18-2.916a4.722 4.722 0 00-.07-.806H3.964v1.526h2.14a1.835 1.835 0 01-.79 1.205c-.356.241-.814.379-1.35.379-1.034 0-1.911-.697-2.225-1.636a2.375 2.375 0 010-1.517c.314-.94 1.191-1.636 2.225-1.636a2.152 2.152 0 011.52.594l1.132-1.13a3.808 3.808 0 00-2.652-1.033zm6.501.55v6.9h.886V11.89h1.465c.603 0 1.11-.196 1.522-.588a1.911 1.911 0 00.635-1.464 1.92 1.92 0 00-.635-1.456 2.125 2.125 0 00-1.522-.598zm2.427.85a1.156 1.156 0 01.823.365 1.176 1.176 0 010 1.686 1.171 1.171 0 01-.877.357H11.35V8.635h1.487a1.156 1.156 0 01.054 0zm4.124 1.175c-.842 0-1.477.308-1.907.925l.781.491c.288-.417.68-.626 1.175-.626a1.255 1.255 0 01.856.323 1.009 1.009 0 01.366.785v.202c-.34-.193-.774-.289-1.3-.289-.617 0-1.11.145-1.479.434-.37.288-.554.677-.554 1.165a1.476 1.476 0 00.525 1.156c.35.308.785.463 1.305.463.61 0 1.098-.27 1.465-.81h.038v.655h.848v-2.909c0-.61-.19-1.09-.568-1.44-.38-.35-.896-.525-1.551-.525zm2.263.154l1.946 4.422-1.098 2.38h.915L24 9.963h-.965l-1.368 3.391h-.02l-1.406-3.39zm-2.146 2.368c.494 0 .88.11 1.156.33 0 .372-.147.696-.44.973a1.413 1.413 0 01-.997.414 1.081 1.081 0 01-.69-.232.708.708 0 01-.293-.578c0-.257.12-.47.363-.647.24-.173.54-.26.9-.26Z";

const tile = "inline-flex h-6 w-[2.375rem] shrink-0 items-center justify-center rounded-[0.25rem] border border-line bg-white";

function Visa() {
  return (
    <span className={tile} title="Visa">
      <svg viewBox="0 7.8 24 8.4" className="h-2.5 w-auto" aria-hidden>
        <path d={VISA} fill="#1a1f71" />
      </svg>
    </span>
  );
}

function Mastercard() {
  const clip = useId();
  return (
    <span className={tile} title="Mastercard">
      <svg viewBox="0 0 38 24" className="h-4 w-auto" aria-hidden>
        <defs>
          <clipPath id={clip}>
            <circle cx="14" cy="12" r="10" />
          </clipPath>
        </defs>
        <circle cx="14" cy="12" r="10" fill="#eb001b" />
        <circle cx="24" cy="12" r="10" fill="#f79e1b" />
        <circle cx="24" cy="12" r="10" fill="#ff5f00" clipPath={`url(#${clip})`} />
      </svg>
    </span>
  );
}

function ApplePay() {
  // the Apple Pay mark carries its own rounded frame
  return (
    <span className="inline-flex h-6 shrink-0 rounded-[0.25rem] bg-white" title="Apple Pay">
      <svg viewBox="0 4.3 24 15.4" className="h-6 w-auto" aria-hidden>
        <path d={APPLE_PAY} fill="#000" />
      </svg>
    </span>
  );
}

function GooglePay() {
  return (
    <span className={tile} title="Google Pay">
      <svg viewBox="0 7.1 24 9.8" className="h-3 w-auto" aria-hidden>
        <path d={GOOGLE_PAY} fill="#3c4043" />
      </svg>
    </span>
  );
}

/** The four marks in a row, labelled for screen readers. */
export function CardMarks({ className }: { className?: string }) {
  return (
    <span role="img" aria-label="Visa, Mastercard, Apple Pay and Google Pay accepted" className={cn("inline-flex flex-wrap items-center gap-1.5", className)}>
      <Visa />
      <Mastercard />
      <ApplePay />
      <GooglePay />
    </span>
  );
}

/** "Secure payments by Nomod", the line under the marks. */
export function SecuredBy({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1 text-[0.6875rem] text-muted-ink", className)}>
      <Lock className="size-3 text-brand-700" strokeWidth={2} />
      Secure online payment by <span className="font-semibold text-ink">Nomod</span>
    </span>
  );
}

const OTHER: Partial<Record<Payment, string>> = { cod: "Cash on delivery", bank: "Bank transfer" };

/**
 * Ways to pay, from the store settings: the card marks and the Nomod line when online payment is on, then cash on
 * delivery and bank transfer as plain chips. `others` = false shows the online part only. Nothing until the settings load
 * (the box keeps its height, so the page does not jump); nothing at all when online payment is off and `others` is false.
 */
export function PaymentBadges({ className, others = true, title }: { className?: string; others?: boolean; title?: string }) {
  const store = useStoreInfo();
  const pay = store?.payments ?? [];
  const card = pay.includes("card");
  const rest = others ? pay.flatMap((p) => (OTHER[p] ? [OTHER[p]] : [])) : [];
  if (store && !card && !rest.length) return null;
  return (
    <div className={cn("grid min-h-6 gap-2", className)}>
      {title && store && <p className="text-xs font-semibold text-ink">{title}</p>}
      {(card || rest.length > 0) && (
        <div className="flex flex-wrap items-center gap-1.5">
          {card && <CardMarks />}
          {rest.map((l) => (
            <span key={l} className="inline-flex h-6 items-center rounded-[0.25rem] border border-line bg-white px-1.5 text-[0.6875rem] font-semibold text-ink/80">
              {l}
            </span>
          ))}
        </div>
      )}
      {card && <SecuredBy />}
    </div>
  );
}
