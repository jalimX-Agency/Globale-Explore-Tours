"use client";

import { useId, useState } from "react";
import { countries } from "@/lib/partner";
import { Input } from "@/components/admin/ui/input";

/** Suggests the countries while typing; anything else can still be written. */
export function CountryInput(props: React.ComponentProps<typeof Input>) {
  const id = useId();
  const [names] = useState(countries);
  return (
    <>
      <Input {...props} list={id} maxLength={100} autoComplete="off" />
      <datalist id={id}>{names.map((n) => <option key={n} value={n} />)}</datalist>
    </>
  );
}
