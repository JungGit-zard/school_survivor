// B10·B05 소품 재질 설정 4가지의 숨긴 예열 스텁(plan_v2 공통 규칙 10). BossPropShaderPrewarm이 stage5·stage6에서만 붙인다.
// 마운트 때 만들고 스테이지 도중 떼지 않는다(dispose하면 프로그램이 지워진다).
import { useEffect, useMemo } from 'react'
import { createSchoolBossPropPrewarmStubs } from './schoolBossPropKit.js'

export default function SchoolBossPropPrewarm() {
  const stubs = useMemo(() => createSchoolBossPropPrewarmStubs(), [])
  useEffect(() => () => stubs.dispose(), [stubs])
  return <primitive object={stubs.group} />
}
