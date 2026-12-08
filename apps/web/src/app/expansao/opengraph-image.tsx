import { ImageResponse } from 'next/og';

export const runtime = 'edge';
export const alt = 'Conexão Maçônica | Expansão Nacional — Novas cidades, novas conexões';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default function ExpansaoOpenGraphImage() {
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
          <span>Conexão Maçônica · Expansão Nacional</span>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '18px', maxWidth: '980px' }}>
          <div style={{ fontSize: 60, fontWeight: 700, lineHeight: 1.12, color: '#FFFFFF' }}>
            A força da nossa tradição. A velocidade do mundo digital.
          </div>
          <div style={{ fontSize: 26, lineHeight: 1.4, color: '#F0EBE2', fontFamily: 'sans-serif' }}>
            Novas cidades, novas conexões. Empresas, profissionais, benefícios, Lojas Maçônicas e oportunidades para a família maçônica.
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
          <span style={{ color: '#F8F5EF' }}>conexaomaconica.com.br/expansao</span>
        </div>
      </div>
    ),
    { ...size },
  );
}

