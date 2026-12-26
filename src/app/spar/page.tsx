import { redirect } from "next/navigation";

/** The practice room moved to the home page. Old links still work. */
export default function SparPage() {
  redirect("/");
}
