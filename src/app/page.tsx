import { Metadata } from "next";
import { Navbar } from "@/components/layout/Navbar";
import { Footer } from "@/components/layout/Footer";
import { HeroSection } from "@/components/home/HeroSection";
import { ShopByCategory } from "@/components/home/ShopByCategory";
import { LiveMarketplaceShowcase } from "@/components/home/LiveMarketplaceShowcase";
import { HowItWorks } from "@/components/home/HowItWorks";
import { WhyKridha } from "@/components/home/WhyKridha";
import { TestimonialsSection } from "@/components/home/TestimonialsSection";
import { CtaBanner } from "@/components/home/CtaBanner";
import { EngineeringSpotlight } from "@/components/home/EngineeringSpotlight";
import { KridhaFAQ } from "@/components/home/faq";

export const metadata: Metadata = {
  title: "Kridha — Hyperlocal B2B + B2C Wholesale Self-Pickup Marketplace",
  description:
    "Buy fresh grains, mustard oil, dal, atta, and spices directly from verified nearby suppliers in Gorakhpur with bulk price tiers, 5% booking advance, and OTP-verified store pickup.",
};

export default function HomePage() {
  return (
    <main>
      <Navbar />
      <HeroSection />
      <ShopByCategory />
      <LiveMarketplaceShowcase />
      <HowItWorks />
      <WhyKridha />
      <TestimonialsSection />
      <CtaBanner />
      <EngineeringSpotlight />
      <KridhaFAQ />
      <Footer />
    </main>
  );
}
