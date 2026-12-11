import { Component, Fragment, type ErrorInfo, type ReactNode } from 'react'
import { clearSave } from '../game/engine'
import { portrait } from './art'

// 画面のどこかで例外が出たときの受け皿。真っ白のまま止めず、戻る道を2つ出す。
// 「タイトルへ」は続きのデータを残したまま題名に戻る。同じ所でまた止まるなら「セーブを消して最初から」（卒業アルバムは消さない）
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null; round: number }> {
  state = { error: null as Error | null, round: 0 }

  static getDerivedStateFromError(error: Error) {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('画面の表示で止まりました', error, info.componentStack)
  }

  // 中身を作り直す（App の状態が初めからになり、題名画面に戻る）
  private back = (wipe: boolean) => {
    if (wipe) clearSave()
    this.setState((st) => ({ error: null, round: st.round + 1 }))
  }

  render() {
    if (!this.state.error) return <Fragment key={this.state.round}>{this.props.children}</Fragment>
    return (
      <div className="screen title" role="alert">
        <div className="title-mark">大笑芸能学院</div>
        {portrait('haibara', 'normal') && <img className="boundary-face" src={portrait('haibara', 'normal')} alt="" draggable={false} />}
        <h1 className="boundary-title">うまく開けませんでした</h1>
        <p className="title-lead">
          画面の表示の途中で止まりました。
          <br />
          タイトルに戻って、もう一度「続きから」を試してください。
          <br />
          同じところで止まるときは、セーブを消して最初から始められます（卒業アルバムは残ります）。
        </p>
        <button className="primary big" onClick={() => this.back(false)}>
          タイトルへ
        </button>
        <button className="big" onClick={() => this.back(true)}>
          セーブを消して最初から
        </button>
        <details className="boundary-detail">
          <summary>くわしい情報</summary>
          <p>{String(this.state.error.message || this.state.error).slice(0, 160)}</p>
        </details>
      </div>
    )
  }
}
