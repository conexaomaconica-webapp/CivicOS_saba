import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { ImageResponse } from 'next/og';

export const runtime = 'nodejs';
export const alt = 'Conexão Maçônica | Expansão Nacional — Novas cidades, novas conexões';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

async function loadBrandLogoDataUri(): Promise<string | null> {
  const candidates = [
    path.join(process.cwd(), 'public', 'logoconexao_red_vert.png'),
    path.join(process.cwd(), 'apps', 'web', 'public', 'logoconexao_red_vert.png'),
  ];
  for (const filePath of candidates) {
    try {
      const buf = await readFile(filePath);
      return `data:image/png;base64,${buf.toString('base64')}`;
    } catch {
      // Tenta próximo caminho candidato
    }
  }
  return null;
}

export default async function ExpansaoOpenGraphImage() {
  const logoDataUri = await loadBrandLogoDataUri();

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: '56px 72px',
          background: 'linear-gradient(135deg, #301015 0%, #5D1523 55%, #301015 100%)',
          color: '#F8F5EF',
          fontFamily: 'Georgia, serif',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '24px',
          }}
        >
          {logoDataUri ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={logoDataUri}
              alt="Conexão Maçônica"
              width={260}
              height={82}
              style={{ objectFit: 'contain' }}
            />
          ) : (
            <span
              style={{
                fontSize: 28,
                letterSpacing: '0.12em',
                textTransform: 'uppercase',
                color: '#F8F5EF',
                fontWeight: 700,
              }}
            >
              Conexão Maçônica
            </span>
          )}

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              borderRadius: '999px',
              border: '1px solid rgba(201,162,39,0.55)',
              backgroundColor: 'rgba(48,16,21,0.75)',
              padding: '10px 22px',
              fontSize: 18,
              letterSpacing: '0.18em',
              textTransform: 'uppercase',
              color: '#C9A227',
              fontFamily: 'sans-serif',
              fontWeight: 700,
            }}
          >
            EXPANSÃO NACIONAL
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '18px', maxWidth: '980px' }}>
          <div style={{ fontSize: 58, fontWeight: 700, lineHeight: 1.12, color: '#FFFFFF' }}>
            A força da nossa tradição. O poder da nossa conexão.
          </div>
          <div style={{ fontSize: 26, lineHeight: 1.4, color: '#F0EBE2', fontFamily: 'sans-serif' }}>
            Novas cidades, novas conexões. Empresas, profissionais, Lojas Maçônicas, benefícios e oportunidades para a família maçônica em todo o Brasil.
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

