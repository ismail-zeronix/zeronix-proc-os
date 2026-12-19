import { addressText, type AddressParts } from "./address";

/** A contact as a paper names it: the address as it is printed, and the number under its own country's name. */
export const partyOf = (c: AddressParts & { name: string; nameAr: string; paperLang: string; taxNumber: string }) => ({ name: c.name, nameAr: c.nameAr, paperLang: c.paperLang, address: addressText(c), trn: c.taxNumber, country: c.country });
