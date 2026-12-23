import ParentShell from "@/components/ParentShell";
import TranslationStatus from "@/components/TranslationStatus";

export default function ParentLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <ParentShell>
      <TranslationStatus />
      {children}
    </ParentShell>
  );
}
