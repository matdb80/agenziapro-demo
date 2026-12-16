import { useState } from 'react'
import { StoreProvider, useStore } from '@/lib/store'
import { Layout, type Vista } from '@/sections/Layout'
import { Login } from '@/sections/Login'
import { Panoramica } from '@/sections/Panoramica'
import { Ditte } from '@/sections/Ditte'
import { Clienti } from '@/sections/Clienti'
import { Listini } from '@/sections/Listini'
import { Promo_ } from '@/sections/Promo'
import { Ordini } from '@/sections/Ordini'
import { InvioPromo } from '@/sections/InvioPromo'
import { Utenti } from '@/sections/Utenti'
import { AgenziaPage } from '@/sections/Agenzia'

function Contenuto() {
  const { sessione } = useStore()
  const [vista, setVista] = useState<Vista>({ pagina: 'panoramica' })

  if (!sessione) return <Login />

  return (
    <Layout vista={vista} naviga={setVista}>
      {vista.pagina === 'panoramica' && <Panoramica naviga={setVista} />}
      {vista.pagina === 'ditte' && <Ditte />}
      {vista.pagina === 'clienti' && <Clienti idSelezionato={vista.id} />}
      {vista.pagina === 'listini' && <Listini />}
      {vista.pagina === 'promo' && <Promo_ />}
      {vista.pagina === 'invio-promo' && <InvioPromo />}
      {vista.pagina === 'ordini' && (
        <Ordini
          idSelezionato={vista.id}
          nuovo={vista.nuovo}
          naviga={(v) => setVista({ pagina: 'ordini', id: v.id, nuovo: v.nuovo })}
        />
      )}
      {vista.pagina === 'utenti' && <Utenti />}
      {vista.pagina === 'anagrafia-agenzia' && <AgenziaPage />}
    </Layout>
  )
}

export default function App() {
  return (
    <StoreProvider>
      <Contenuto />
    </StoreProvider>
  )
}
