function App() {
  return (
    <main className="landing">
      <div className="grain" aria-hidden="true" />
      <section className="hero" aria-labelledby="game-title">
        <p className="eyebrow">UM JOGO DE ESTRATÉGIA, BLEFE E MISTÉRIO</p>
        <h1 id="game-title">TENEBIS</h1>
        <div className="ornament" aria-hidden="true"><span />✦<span /></div>
        <p className="intro">
          A noite esconde verdades. Entre alianças, suspeitas e escolhas,
          descubra em quem ainda é possível confiar.
        </p>
        <div className="actions">
          <button className="primary-button" type="button" disabled>
            Em breve — criar partida
          </button>
          <button className="secondary-button" type="button" disabled>
            Entrar com código
          </button>
        </div>
        <p className="status">O universo está sendo preparado.</p>
      </section>
      <footer>UMA EXPERIÊNCIA DE MISTÉRIO E SOBREVIVÊNCIA</footer>
    </main>
  );
}

export default App;
