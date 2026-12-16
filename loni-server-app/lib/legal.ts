/**
 * In-app Privacy Policy and Terms of Service. Kept in step with the website
 * (loni-web/src/pages/PrivacyPage.tsx, TermsPage.tsx). PLACEHOLDER WORDING:
 * have counsel review both (Nigeria's NDPA applies) before release.
 */
export interface LegalDoc {
  title: string;
  updated: string;
  intro: string;
  sections: { title: string; paragraphs: string[] }[];
}

export const LEGAL: Record<'privacy' | 'terms', LegalDoc> = {
  privacy: {
    title: 'Privacy Policy',
    updated: '16 May 2026',
    intro: 'We care about your privacy. This policy explains how LONI collects, uses and protects the personal information of nurses who use LONI Server.',
    sections: [
      { title: 'Information we collect', paragraphs: [
        'Information you give us: your name, contact details, profile photo, and the documents you upload for verification (for example your nursing licence).',
        'Information created as you use the app: call history, ratings and your online status.',
        'Limited technical information (device type, app version, push token) so the app works securely and can reach you.',
      ] },
      { title: 'How we use your information', paragraphs: [
        'To verify your account, connect you with mothers who need help, and keep a record of the support you provided.',
        'A mother sees your name, photo and professional details when you support her.',
        'We do not sell your personal information. We only share it with providers who help us run LONI (hosting, calling, notifications, email), and only as needed.',
      ] },
      { title: 'Security', paragraphs: [
        'We take reasonable measures to protect your information, and treat health-related information about mothers with particular care. No system is completely secure, but we work hard to keep your data safe.',
      ] },
      { title: 'Your rights', paragraphs: [
        'You can view and update your profile at any time. You can ask us to correct or delete your information, or to close your account, by contacting support from the app.',
      ] },
    ],
  },
  terms: {
    title: 'Terms of Service',
    updated: '16 May 2026',
    intro: 'These terms apply to nurses using LONI Server. By using the app you agree to them.',
    sections: [
      { title: 'Your account', paragraphs: [
        'Give accurate information and keep your login details private. Nurse accounts are reviewed before they become active, and we may suspend an account that breaks these terms or puts mothers at risk.',
      ] },
      { title: 'Nurses', paragraphs: [
        'You confirm you hold a valid nursing licence. LONI connects you with mothers for support and guidance by voice; you remain responsible for the advice you give and should direct a mother to emergency care whenever her situation needs it. LONI is not an emergency service; in a life-threatening emergency a mother should call emergency services.',
      ] },
      { title: 'Conduct', paragraphs: [
        'Treat every mother with respect and keep what you learn about her confidential. Do not record calls or share her information outside LONI.',
      ] },
      { title: 'Changes and contact', paragraphs: [
        'We may update these terms and will tell you in the app when we do. Questions? Contact support from the app.',
      ] },
    ],
  },
};
