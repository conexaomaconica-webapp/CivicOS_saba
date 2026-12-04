import { ImageResponse } from 'next/og';

export const runtime = 'edge';
export const alt = 'Baixe o App Conexão Maçônica — Android e iOS';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default function AppOpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: '64px 72px',
          background: 'linear-gradient(135deg, #301015 0%, #5D1523 55%, #301015 100%)',
          color: '#F8F5EF',
          fontFamily: 'Georgia, serif',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '14px',
            fontSize: 22,
            letterSpacing: '0.18em',
            textTransform: 'uppercase',
            color: '#C9A227',
            fontWeight: 700,
          }}
        >
          <span>Conexão Maçônica · Aplicativo Oficial</span>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '18px', maxWidth: '940px' }}>
          <div style={{ fontSize: 64, fontWeight: 700, lineHeight: 1.1, color: '#FFFFFF' }}>
            Grandes conexões na palma da sua mão.
          </div>
          <div style={{ fontSize: 28, lineHeight: 1.4, color: '#F0EBE2', fontFamily: 'sans-serif' }}>
            Disponível para Android (Google Play) e iOS (App Store). Empresas, profissionais, benefícios, Lojas e eventos.
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            borderTop: '1px solid rgba(201,162,39,0.4)',
            paddingTop: '24px',
            fontSize: 22,
            color: '#C9A227',
            fontFamily: 'sans-serif',
            fontWeight: 700,
          }}
        >
          <span>Tradição que une! Conexão que fortalece!</span>
          <span style={{ color: '#F8F5EF' }}>conexaomaconica.com.br/app</span>
        </div>
      </div>
    ),
    { ...size },
  );
}

