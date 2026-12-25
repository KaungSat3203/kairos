import LandingPage from "@/components/landing-page";

const CURRENT_YEAR = new Date().getFullYear();

export default function Home() {
  return <LandingPage currentYear={CURRENT_YEAR} />;
}
