import { addressText, type AddressParts } from "./address";
import { termsOf } from "./country";

/** A contact as a paper names it: the address as it is printed, and the number under its own country's name. */
export const partyOf = (c: AddressParts & { name: string; taxNumber: string }) => ({ name: c.name, address: addressText(c), trn: c.taxNumber, taxId: termsOf(c.country).taxId });
