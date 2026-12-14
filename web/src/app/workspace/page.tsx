import { redirect } from "next/navigation";
import { workspace } from "./store";
import Frame from "./frame";
export default async function Workspace() {
  const state = await workspace();
  if (!state) redirect("/");
  return (
    <Frame role={state.role} data={state.view} revision={state.revision} />
  );
}
