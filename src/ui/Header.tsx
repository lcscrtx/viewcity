import { useEffect, useState } from 'react';
import { CloudSun } from 'lucide-react';
import { CITY } from '../config/city';

// Cabeçalho só de leitura: fica no alto, onde a mão não precisa chegar.
export function Header() {
  const [now, setNow] = useState(new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 15_000);
    return () => clearInterval(t);
  }, []);
  return (
    <header className="header">
      <div className="brand-tile">
        <img src="/brand/cidade-conectada-marca.svg" alt="" />
      </div>
      <div className="brand-txt">
        <b>Cidade Conectada</b>
        <span>Painel do Prefeito · {CITY.name}</span>
      </div>
      <div className="header-sep" />
      <div className="clock">
        <b>{now.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</b>
        <span>{now.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })}</span>
      </div>
      <div className="weather">
        <CloudSun size="1.6em" />
        <span>{CITY.weather.split(' · ')[0]}</span>
      </div>
    </header>
  );
}
