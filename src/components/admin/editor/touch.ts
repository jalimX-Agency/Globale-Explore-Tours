/**
 * On a phone, fingers need 44px targets, and an iPhone zooms the page on any field under 16px.
 * Fields are matched by role: FormControl replaces their data-slot.
 */
export const TOUCH =
  "max-lg:[&_:is(input,textarea,[role=combobox])]:text-base " +
  "max-lg:[&_:is(input:not([type=checkbox],[type=radio],[type=file]),[role=combobox],[data-slot=button])]:min-h-11 " +
  "max-lg:[&_label:has([role=checkbox])]:min-h-11 max-lg:[&_:has(>[role=checkbox]+label)>label]:min-h-11";
