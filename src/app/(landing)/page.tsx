import type { Metadata } from 'next';
import HomeView from '@/components/home/HomeView';

export const metadata: Metadata = {
  title: 'AI Content Pro — Przestań tracić godziny na posty, które brzmią jak ChatGPT',
  description:
    'W 30 sekund dostajesz treść pod swoją branżę, w tonie marki — gotową do publikacji. Bez podawania karty kredytowej.',
  keywords: [
    'generator postów ai',
    'social media ai',
    'posty instagram ai',
    'posty linkedin ai',
    'automatyzacja marketingu',
    'tworzenie treści ai',
    'kalendarz social media',
  ],
  authors: [{ name: 'AI Content Pro Team' }],
  openGraph: {
    title: 'AI Content Pro — Przestań tracić godziny na posty, które brzmią jak ChatGPT',
    description:
      'W 30 sekund dostajesz treść pod swoją branżę, w tonie marki — gotową do publikacji. Bez podawania karty kredytowej.',
    type: 'website',
    locale: 'pl_PL',
    siteName: 'AI Content Pro',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'AI Content Pro — Posty social media w tonie Twojej marki',
    description:
      'W 30 sekund dostajesz treść pod swoją branżę, w tonie marki — gotową do publikacji.',
  },
  robots: {
    index: true,
    follow: true,
  },
};

const jsonLdData = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'SoftwareApplication',
      name: 'AI Content Pro',
      applicationCategory: 'BusinessApplication',
      operatingSystem: 'All',
      offers: {
        '@type': 'Offer',
        price: '0',
        priceCurrency: 'PLN',
      },
      aggregateRating: {
        '@type': 'AggregateRating',
        ratingValue: '4.9',
        ratingCount: '1240',
        bestRating: '5',
        worstRating: '1',
      },
      description:
        'Zaawansowane studio AI do generowania spersonalizowanych postów i grafik dla social media w tonie marki klienta.',
    },
    {
      '@type': 'Organization',
      name: 'AI Content Pro',
      url: 'https://aicontentpro.pl',
      logo: 'https://aicontentpro.pl/icon.png',
    },
    {
      '@type': 'FAQPage',
      mainEntity: [
        {
          '@type': 'Question',
          name: 'Czy teksty nie będą brzmieć jak ChatGPT?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'Nie. Ustawiasz głos marki raz — kolejne posty trzymają Twój ton, haczyki i konkret branży, zamiast uniwersalnych formułek.',
          },
        },
        {
          '@type': 'Question',
          name: 'Czy zrozumie moją branżę?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'Wybierasz niszę (albo wpisujesz własną). Od tego momentu tematy, słowa i styl graficzny idą pod Twoich klientów — menu dnia dla restauracji, case study dla SaaS.',
          },
        },
        {
          '@type': 'Question',
          name: 'Czy muszę podawać kartę na start?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'Nie. Konto założysz bez danych płatniczych. Dostajesz darmowe kredyty, żeby wygenerować pierwszy post, grafikę i wrzucić je do kalendarza.',
          },
        },
        {
          '@type': 'Question',
          name: 'Czy mogę od razu publikować?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'Tak. Kopiujesz gotowy format, eksportujesz albo planujesz w kalendarzu. Połączenie kont social dodasz w ustawieniach, gdy będziesz gotów.',
          },
        },
      ],
    },
  ],
};

export default function LandingPage() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLdData) }}
      />
      <HomeView />
    </>
  );
}
