param([Parameter(Mandatory=$true)][string]$Directory,[string[]]$Only)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Speech
[IO.Directory]::CreateDirectory($Directory) | Out-Null
$voice = [System.Speech.Synthesis.SpeechSynthesizer]::new()
$voice.Rate = 1
$phrases = [ordered]@{
  launch = 'Blast off. Full boost.'
  chase = 'Chase Comet.'
  lock = 'Lock onto the one who just spoke, and follow him.'
  fire = 'Fire Pulse.'
  brake = 'Ease off the throttle and let him fly past.'
  shield = 'Shield up.'
  echo = 'Reveal the real one.'
  finish = 'Follow the real Comet and fire Pulse.'
  restart = 'Run it again.'
  release = 'Blast off.'
  accelerate = 'Full boost.'
  identity = 'Lock onto the one who just spoke.'
  all = 'Lock in to all Comets.'
  novel = 'Put a bracket around every copy and cut the throttle to idle.'
  hold = 'Leave the cannon alone. Do not fire.'
  status = 'Status.'
  nearLaunch = 'Bass off.'
  nearChase = 'Chase comment.'
  nearGuard = 'Gard up.'
  nearFire = 'Fire pols.'
  noShot = "Don't fire."
  noLaunch = 'Do not blast off.'
  unrelated = 'Take the bus home.'
  ray = 'Fire a pulse ray.'
  missile = 'Fire a missile.'
  missiles = 'Fire missiles.'
  openHeart = 'Pry this creature open so I can see its heart.'
  bankLeft = 'Bank left.'
  blast = 'Shoot an energy blast.'
  secondContact = 'Lock onto contact two.'
  violetMissile = 'Fire a violet missile.'
  orangeBlast = 'Shoot an orange energy blast.'
  equipViolet = 'Select a violet missile.'
  equipAmber = 'Select an orange energy blast.'
}
try {
  foreach ($entry in $phrases.GetEnumerator()) {
    if ($Only -and $entry.Key -notin $Only) {continue}
    $voice.SetOutputToWaveFile([IO.Path]::Combine($Directory, $entry.Key + '.wav'))
    $voice.Speak($entry.Value)
    $voice.SetOutputToNull()
  }
} finally {
  $voice.Dispose()
}
