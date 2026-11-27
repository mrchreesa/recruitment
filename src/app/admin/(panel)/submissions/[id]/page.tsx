import { redirect } from "next/navigation";

/** Links in alert emails point here; open the record inside the inbox. */
export default async function SubmissionLink({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  redirect(`/admin/submissions?id=${encodeURIComponent(id)}`);
}
